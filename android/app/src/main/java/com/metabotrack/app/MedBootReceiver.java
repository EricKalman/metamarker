package com.metabotrack.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 开机 / 应用升级后恢复服药提醒排程（v1.5.0）。
 *
 * 安卓在重启后会清空所有 AlarmManager 闹钟，若不重新排程，
 * 用户重启手机后就再也收不到服药提醒——这是用药提醒类 App 的必备项。
 */
public class MedBootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            if (intent == null) return;
            String a = intent.getAction();
            if (a == null) return;
            if (Intent.ACTION_BOOT_COMPLETED.equals(a)
                    || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)
                    || "android.intent.action.QUICKBOOT_POWERON".equals(a)
                    || Intent.ACTION_TIME_CHANGED.equals(a)
                    || Intent.ACTION_TIMEZONE_CHANGED.equals(a)) {
                MedReminder.get(context).rescheduleAll();
            }
        } catch (Throwable t) {
            android.util.Log.w("MedBootReceiver", "reschedule failed", t);
        }
    }
}
