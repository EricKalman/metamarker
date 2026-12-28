package com.metabotrack.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;

/**
 * 用药提醒（v1.5.0）：本机定时 + 系统通知栏推送。
 *
 * 设计要点（参考成熟用药提醒 App 的通行做法）：
 *  1. 排程用 AlarmManager 精确闹钟（setExactAndAllowWhileIdle / setAlarmClock），
 *     这是各厂商 ROM 上唯一能保证"到点必响"的本地通道；
 *  2. 同时排一个「漏服巡检」闹钟：每 30 分钟醒来一次，若有未确认的服药贴片，
 *     就发一条通知（直至用户确认或当日周期结束）；
 *  3. 开机 / 应用升级后由 MedBootReceiver 重新排程，避免重启后提醒消失；
 *  4. Android 13+ 需要 POST_NOTIFICATIONS 运行时权限，Android 12+ 需要精确闹钟权限，
 *     已封装 permissionState() / requestPermission() 供前端引导；
 *  5. 各厂商（小米 / 华为 / OPPO / vivo / 荣耀）的省电策略会让后台闹钟延迟，
 *     提供 batteryOptimized() + openBatterySettings() 引导用户加入电池优化白名单，
 *     这是国产 ROM 上提醒能否准时的关键。
 *
 * 所有数据（药品计划 / 服药记录）本体仍存于前端 localStorage，
 * 这里只持有排程所需的最小信息。
 */
public class MedReminder {

    private static final String TAG = "MedReminder";
    private static final String CHANNEL = "med_reminder";
    private static final String CHANNEL_NAME = "用药提醒";
    private static final String PREFS = "med_plan";
    private static final String KEY_PLAN = "plan";

    public static final String ACTION_DOSE = "com.metabotrack.app.MED_DOSE";
    public static final String ACTION_RECHECK = "com.metabotrack.app.MED_RECHECK";
    public static final String ACTION_CHECKUP = "com.metabotrack.app.MED_CHECKUP";
    public static final String EXTRA_MED = "med";
    public static final String EXTRA_TIME = "time";
    public static final String EXTRA_KIND = "kind";   /* dose | recheck | checkup */

    private static final int REQ_DOSE_BASE = 30000;   /* 每个 (药品,时间点) 一个 requestCode */
    private static final int REQ_RECHECK = 39998;
    private static final int REQ_CHECKUP_BASE = 41000; /* v1.6.0：体检/复诊提醒 */
    private static final long RECHECK_INTERVAL = 30 * 60 * 1000L;

    private static volatile MedReminder instance = null;
    private final Context ctx;

    private MedReminder(Context ctx) {
        this.ctx = ctx.getApplicationContext();
        ensureChannel();
    }

    public static MedReminder get(Context ctx) {
        if (instance == null) {
            synchronized (MedReminder.class) {
                if (instance == null) instance = new MedReminder(ctx);
            }
        }
        return instance;
    }

    /* ---------------- 计划 ---------------- */

    public void setPlan(String planJson) {
        if (planJson == null) planJson = "[]";
        try {
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putString(KEY_PLAN, planJson).apply();
        } catch (Throwable t) {
            Log.w(TAG, "save plan failed", t);
        }
        rescheduleAll();
    }

    public String getPlan() {
        try {
            return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_PLAN, "[]");
        } catch (Throwable t) {
            return "[]";
        }
    }

    /** 应用启动 / 开机 / 计划变更时重排全部闹钟 */
    public void rescheduleAll() {
        ensureChannel();
        try {
            cancelAll();
            String plan = getPlan();
            if (plan == null || plan.length() == 0) return;
            JSONArray arr = new JSONArray(plan);
            int idx = 0;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject m = arr.optJSONObject(i);
                if (m == null) continue;
                String name = m.optString("name", "药物");
                String dose = m.optString("dose", "");
                int cycle = m.optInt("cycle", 1);
                if (cycle < 1) cycle = 1;
                String start = m.optString("startDate", "");
                JSONArray times = m.optJSONArray("times");
                if (times == null) continue;
                for (int t = 0; t < times.length(); t++) {
                    String hhmm = times.optString(t, "");
                    int[] hm = parseHM(hhmm);
                    if (hm == null) continue;
                    scheduleDose(REQ_DOSE_BASE + (idx++), name, dose, hhmm, hm[0], hm[1], cycle, start);
                }
            }
            scheduleRecheck();
            Log.i(TAG, "scheduled " + idx + " dose alarms");
        } catch (Throwable t) {
            Log.e(TAG, "reschedule failed", t);
        }
        rescheduleCheckups();
    }

    /* ---------------- 体检 / 复诊提醒（v1.6.0） ----------------
     * checkupsJson: [{"id":"c1","title":"年度体检","date":"2026-10-01","time":"08:30","note":"空腹"}]
     * 到点发一次性通知，点击跳转用药提醒模块（复诊列表也在那里展示）。 */
    public void setCheckups(String checkupsJson) {
        if (checkupsJson == null) checkupsJson = "[]";
        try {
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putString("checkups", checkupsJson).apply();
        } catch (Throwable t) {
            Log.w(TAG, "save checkups failed", t);
        }
        rescheduleCheckups();
    }

    public String getCheckups() {
        try {
            return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("checkups", "[]");
        } catch (Throwable t) {
            return "[]";
        }
    }

    private void rescheduleCheckups() {
        try {
            cancelCheckups();
            JSONArray arr = new JSONArray(getCheckups());
            for (int i = 0; i < arr.length(); i++) {
                JSONObject c = arr.optJSONObject(i);
                if (c == null) continue;
                String title = c.optString("title", "体检提醒");
                String date = c.optString("date", "");
                String time = c.optString("time", "08:00");
                String note = c.optString("note", "");
                int[] ymd = parseYMD(date);
                int[] hm = parseHM(time);
                if (ymd == null || hm == null) continue;
                Calendar cal = Calendar.getInstance();
                cal.set(ymd[0], ymd[1] - 1, ymd[2], hm[0], hm[1], 0);
                cal.set(Calendar.MILLISECOND, 0);
                long trigger = cal.getTimeInMillis();
                if (trigger <= System.currentTimeMillis()) continue;   /* 已过期不排 */
                scheduleCheckupAlarm(REQ_CHECKUP_BASE + i, title, note, date, time, trigger);
            }
        } catch (Throwable t) {
            Log.w(TAG, "rescheduleCheckups failed", t);
        }
    }

    private void scheduleCheckupAlarm(int reqCode, String title, String note,
                                      String date, String time, long trigger) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(ctx, MedAlarmReceiver.class);
        i.setAction(ACTION_CHECKUP);
        i.putExtra(EXTRA_KIND, "checkup");
        i.putExtra("title", title);
        i.putExtra("note", note);
        i.putExtra("date", date);
        i.putExtra(EXTRA_TIME, time);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, reqCode, i, piFlags());
        try {
            if (Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pi);
            else am.set(AlarmManager.RTC_WAKEUP, trigger, pi);
        } catch (Throwable t) {
            try { am.set(AlarmManager.RTC_WAKEUP, trigger, pi); } catch (Throwable ignored) { }
        }
    }

    private void cancelCheckups() {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            for (int r = REQ_CHECKUP_BASE; r < REQ_CHECKUP_BASE + 200; r++) {
                PendingIntent pi = PendingIntent.getBroadcast(ctx, r,
                        new Intent(ctx, MedAlarmReceiver.class), piFlagsNoCreate());
                if (pi != null) { am.cancel(pi); pi.cancel(); }
            }
        } catch (Throwable t) {
            Log.w(TAG, "cancelCheckups failed", t);
        }
    }

    private void scheduleDose(int reqCode, String name, String dose, String hhmm,
                              int hour, int min, int cycle, String startDate) {
        long trigger = nextTrigger(hour, min, cycle, startDate);
        if (trigger <= 0) return;
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(ctx, MedAlarmReceiver.class);
        i.setAction(ACTION_DOSE);
        i.putExtra(EXTRA_MED, name);
        i.putExtra(EXTRA_TIME, hhmm);
        i.putExtra("dose", dose);
        i.putExtra(EXTRA_KIND, "dose");
        PendingIntent pi = PendingIntent.getBroadcast(ctx, reqCode, i, piFlags());
        setExact(am, trigger, pi);
    }

    /** 漏服巡检：每 30 分钟醒一次，有未确认项就再推一次 */
    private void scheduleRecheck() {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(ctx, MedAlarmReceiver.class);
        i.setAction(ACTION_RECHECK);
        i.putExtra(EXTRA_KIND, "recheck");
        PendingIntent pi = PendingIntent.getBroadcast(ctx, REQ_RECHECK, i, piFlags());
        long trigger = System.currentTimeMillis() + RECHECK_INTERVAL;
        try {
            if (Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pi);
            else am.set(AlarmManager.RTC_WAKEUP, trigger, pi);
        } catch (Throwable t) {
            try { am.set(AlarmManager.RTC_WAKEUP, trigger, pi); } catch (Throwable ignored) { }
        }
    }

    /**
     * 计算下一次触发时刻：按 cycle 天为周期，从 startDate 起算。
     * 若今天的周期日不是服药日，则顺延到下一个周期日。
     */
    private long nextTrigger(int hour, int min, int cycle, String startDate) {
        try {
            Calendar base = Calendar.getInstance();
            int[] ymd = parseYMD(startDate);
            if (ymd != null) {
                base.set(ymd[0], ymd[1] - 1, ymd[2], 0, 0, 0);
                base.set(Calendar.MILLISECOND, 0);
            } else {
                base.set(Calendar.HOUR_OF_DAY, 0);
                base.set(Calendar.MINUTE, 0);
                base.set(Calendar.SECOND, 0);
                base.set(Calendar.MILLISECOND, 0);
            }
            Calendar today0 = Calendar.getInstance();
            today0.set(Calendar.HOUR_OF_DAY, 0);
            today0.set(Calendar.MINUTE, 0);
            today0.set(Calendar.SECOND, 0);
            today0.set(Calendar.MILLISECOND, 0);

            long dayMs = 24 * 60 * 60 * 1000L;
            long diffDays = (today0.getTimeInMillis() - base.getTimeInMillis()) / dayMs;
            if (diffDays < 0) diffDays = 0;
            long offset = diffDays % cycle;
            Calendar day = (Calendar) today0.clone();
            /* 今天不是周期日 → 顺延 (cycle - offset) 天 */
            long add = (offset == 0) ? 0 : (cycle - offset);
            day.setTimeInMillis(day.getTimeInMillis() + add * dayMs);
            day.set(Calendar.HOUR_OF_DAY, hour);
            day.set(Calendar.MINUTE, min);
            day.set(Calendar.SECOND, 0);
            day.set(Calendar.MILLISECOND, 0);
            long trigger = day.getTimeInMillis();
            if (trigger <= System.currentTimeMillis()) {
                /* 今天这次已过 → 排到下一个周期日的同一时刻 */
                trigger += cycle * dayMs;
            }
            return trigger;
        } catch (Throwable t) {
            return 0;
        }
    }

    private void setExact(AlarmManager am, long trigger, PendingIntent pi) {
        try {
            if (Build.VERSION.SDK_INT >= 23) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pi);
            } else if (Build.VERSION.SDK_INT >= 19) {
                am.setExact(AlarmManager.RTC_WAKEUP, trigger, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, trigger, pi);
            }
        } catch (Throwable t) {
            /* 个别 ROM 限制精确闹钟（Android 12+ 需 SCHEDULE_EXACT_ALARM）→ 退化为普通闹钟 */
            try { am.set(AlarmManager.RTC_WAKEUP, trigger, pi); } catch (Throwable ignored) { }
        }
        /* 再挂一个 setAlarmClock 兜底：状态栏显示闹钟图标，厂商更不容易杀掉 */
        try {
            if (Build.VERSION.SDK_INT >= 21) {
                Intent show = new Intent(ctx, MainActivity.class);
                show.putExtra("goto", "meds");
                PendingIntent si = PendingIntent.getActivity(ctx, pi.hashCode() + 7, show, piFlags());
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(trigger, si), pi);
            }
        } catch (Throwable ignored) { }
    }

    private void cancelAll() {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            for (int r = REQ_DOSE_BASE; r < REQ_DOSE_BASE + 500; r++) {
                PendingIntent pi = PendingIntent.getBroadcast(ctx, r,
                        new Intent(ctx, MedAlarmReceiver.class), piFlagsNoCreate());
                if (pi != null) { am.cancel(pi); pi.cancel(); }
            }
            PendingIntent pr = PendingIntent.getBroadcast(ctx, REQ_RECHECK,
                    new Intent(ctx, MedAlarmReceiver.class), piFlagsNoCreate());
            if (pr != null) { am.cancel(pr); pr.cancel(); }
        } catch (Throwable t) {
            Log.w(TAG, "cancelAll failed", t);
        }
    }

    private static int piFlags() {
        int f = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) f |= PendingIntent.FLAG_IMMUTABLE;
        return f;
    }

    private static int piFlagsNoCreate() {
        int f = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= 23) f |= PendingIntent.FLAG_IMMUTABLE;
        return f;
    }

    /* ---------------- 漏服快照（由前端在计划/服药状态变化时写入） ----------------
     * 结构：[{"name":"二甲双胍","time":"08:00","missMin":73}]
     * missMin = 已错过多少分钟（用于通知文案）                                */

    public void setPending(String json) {
        try {
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putString("pending", json == null ? "[]" : json).apply();
        } catch (Throwable ignored) { }
    }

    public String getPending() {
        try {
            return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("pending", "[]");
        } catch (Throwable t) {
            return "[]";
        }
    }

    public static class PendingSummary {
        public int count;
        public String text;
    }

    /** 把漏服快照汇总成一句通知文案 */
    public static PendingSummary summarizePending(String json) {
        PendingSummary s = new PendingSummary();
        try {
            JSONArray arr = new JSONArray(json);
            if (arr.length() == 0) return null;
            List<String> parts = new ArrayList<String>();
            long maxMiss = 0;
            for (int i = 0; i < arr.length() && i < 5; i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String name = o.optString("name", "药物");
                String time = o.optString("time", "");
                long miss = o.optLong("missMin", 0);
                if (miss > maxMiss) maxMiss = miss;
                parts.add(name + (time.length() > 0 ? "（" + time + "）" : "") + " 已错过 " + missText(miss));
            }
            s.count = arr.length();
            s.text = join(parts, "；") + "。请尽快补服或咨询医师；服完后回到应用点「确认已服药」。";
            return s;
        } catch (Throwable t) {
            return null;
        }
    }

    private static String missText(long minutes) {
        if (minutes < 60) return minutes + " 分钟";
        long h = minutes / 60;
        long m = minutes % 60;
        return m > 0 ? (h + " 小时 " + m + " 分") : (h + " 小时");
    }

    private static String join(List<String> parts, String sep) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < parts.size(); i++) {
            if (i > 0) sb.append(sep);
            sb.append(parts.get(i));
        }
        return sb.toString();
    }

    /* ---------------- 通知 ---------------- */

    private void ensureChannel() {
        try {
            if (Build.VERSION.SDK_INT < 26) return;
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
            NotificationChannel ch = new NotificationChannel(CHANNEL, CHANNEL_NAME,
                    NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("到点提醒你按时服药");
            ch.enableVibration(true);
            ch.enableLights(true);
            ch.setShowBadge(true);
            ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        } catch (Throwable t) {
            Log.w(TAG, "ensureChannel failed", t);
        }
    }

    /** 直接发一条通知（到点 / 漏服巡检 / 测试都走这里） */
    public void notifyNow(String title, String text, int id) {
        try {
            if (!canNotify()) return;
            android.app.NotificationManager nm =
                    (android.app.NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            Intent tap = new Intent(ctx, MainActivity.class);
            tap.putExtra("goto", "meds");
            tap.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi = PendingIntent.getActivity(ctx, id + 5000, tap, piFlags());

            android.app.Notification.Builder b;
            if (Build.VERSION.SDK_INT >= 26) {
                b = new android.app.Notification.Builder(ctx, CHANNEL);
            } else {
                b = new android.app.Notification.Builder(ctx);
                b.setPriority(android.app.Notification.PRIORITY_MAX);
                b.setDefaults(android.app.Notification.DEFAULT_ALL);
            }
            b.setSmallIcon(android.R.drawable.ic_popup_reminder)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setStyle(new android.app.Notification.BigTextStyle().bigText(text))
                    .setContentIntent(pi)
                    .setAutoCancel(true)
                    .setWhen(System.currentTimeMillis())
                    .setShowWhen(true);
            nm.notify(id, b.build());
        } catch (Throwable t) {
            Log.w(TAG, "notify failed", t);
        }
    }

    private boolean canNotify() {
        try {
            if (Build.VERSION.SDK_INT < 33) return true;
            return ctx.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
        } catch (Throwable t) {
            return true;
        }
    }

    public String permissionState() {
        if (Build.VERSION.SDK_INT < 33) return "not-needed";
        return canNotify() ? "granted" : "denied";
    }

    public void requestPermission(android.app.Activity act) {
        try {
            if (Build.VERSION.SDK_INT < 33) return;
            act.requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 1004);
        } catch (Throwable ignored) { }
    }

    /* ---------------- 厂商省电策略 ---------------- */

    public boolean batteryOptimized() {
        try {
            if (Build.VERSION.SDK_INT < 23) return false;
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm == null) return false;
            return !pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        } catch (Throwable t) {
            return false;
        }
    }

    public void openBatterySettings(android.app.Activity act) {
        try {
            Intent i;
            if (Build.VERSION.SDK_INT >= 23) {
                i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:" + ctx.getPackageName()));
            } else {
                i = new Intent(Settings.ACTION_SETTINGS);
            }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
        } catch (Throwable t) {
            try {
                Intent i = new Intent(Settings.ACTION_SETTINGS);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                act.startActivity(i);
            } catch (Throwable ignored) { }
        }
    }

    /* ---------------- 工具 ---------------- */

    private static int[] parseHM(String hhmm) {
        if (hhmm == null) return null;
        String[] p = hhmm.split(":");
        if (p.length < 2) return null;
        try {
            int h = Integer.parseInt(p[0].trim());
            int m = Integer.parseInt(p[1].trim());
            if (h < 0 || h > 23 || m < 0 || m > 59) return null;
            return new int[]{h, m};
        } catch (Throwable t) {
            return null;
        }
    }

    private static int[] parseYMD(String s) {
        if (s == null) return null;
        String[] p = s.split("-");
        if (p.length < 3) return null;
        try {
            return new int[]{Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2])};
        } catch (Throwable t) {
            return null;
        }
    }

    /* 广播接收器见 MedAlarmReceiver.java（到点/巡检）与 MedBootReceiver.java（开机恢复） */
}
