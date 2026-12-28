package com.metabotrack.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 服药提醒广播接收器（v1.5.0）。
 *
 * 两类触发：
 *  · ACTION_DOSE   —— 某个药品的某个时间点到了，发一条服药通知；
 *  · ACTION_RECHECK—— 每 30 分钟巡检一次：读取前端写入的「待服药」快照，
 *                     只要还有未确认的贴片就再推一次，直到确认或当日周期结束。
 *
 * 通知点击 → PendingIntent 打开 MainActivity 并带 extra goto=meds，
 * 由 MainActivity.handleIntentRoute 调 window.__mtGo('meds') 跳到用药提醒模块。
 */
public class MedAlarmReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            MedReminder mr = MedReminder.get(context);
            if (intent == null) { mr.rescheduleAll(); return; }
            String kind = intent.getStringExtra(MedReminder.EXTRA_KIND);
            if (MedReminder.ACTION_RECHECK.equals(intent.getAction()) || "recheck".equals(kind)) {
                recheck(context, mr);
            } else if (MedReminder.ACTION_CHECKUP.equals(intent.getAction()) || "checkup".equals(kind)) {
                checkup(mr, intent);
            } else {
                dose(context, mr, intent);
            }
            /* 每次触发后把后续闹钟续上（精确闹钟是一次性的） */
            mr.rescheduleAll();
        } catch (Throwable t) {
            android.util.Log.w("MedAlarmReceiver", "onReceive failed", t);
        }
    }

    /** v1.6.0：体检 / 复诊到点提醒 */
    private void checkup(MedReminder mr, Intent intent) {
        String title = intent.getStringExtra("title");
        String note = intent.getStringExtra("note");
        String date = intent.getStringExtra("date");
        String time = intent.getStringExtra(MedReminder.EXTRA_TIME);
        if (title == null) title = "体检提醒";
        String text = (date != null ? date + " " : "") + (time != null && time.length() > 0 ? time + " " : "")
                + (note != null && note.length() > 0 ? "· " + note : "")
                + "别忘了按时前往。";
        mr.notifyNow("体检/复诊提醒：" + title, text, 666000);
    }

    private void dose(Context context, MedReminder mr, Intent intent) {
        String name = intent.getStringExtra(MedReminder.EXTRA_MED);
        String time = intent.getStringExtra(MedReminder.EXTRA_TIME);
        String dose = intent.getStringExtra("dose");
        if (name == null) name = "药物";
        if (time == null) time = "";
        String text = (dose != null && dose.length() > 0 ? "剂量：" + dose + "。" : "")
                + "请按时服用，服完后回到应用点「确认已服药」。";
        mr.notifyNow("该吃药了：" + name + (time.length() > 0 ? "（" + time + "）" : ""),
                text, notifId(name, time));
    }

    /**
     * 漏服巡检：读 MedReminder 的「pending 快照」（由前端在每次计划/服药状态变化时
     * 通过 MedReminder.setPending() 写入）。有未服药项就发聚合通知。
     */
    private void recheck(Context context, MedReminder mr) {
        String pending = mr.getPending();
        if (pending == null || pending.length() == 0 || "[]".equals(pending)) return;
        MedReminder.PendingSummary summary = MedReminder.summarizePending(pending);
        if (summary == null || summary.count <= 0) return;
        mr.notifyNow("还有 " + summary.count + " 项药未确认服用", summary.text, 888888);
    }

    private static int notifId(String name, String time) {
        return 70000 + Math.abs((String.valueOf(name) + String.valueOf(time)).hashCode() % 20000);
    }
}
