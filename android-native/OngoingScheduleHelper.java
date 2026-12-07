package com.rhythmai.smartschedule;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;

public class OngoingScheduleHelper {

    private static final String CHANNEL_ID = "rhythm_ongoing_lockscreen";
    private static final int NOTIFICATION_ID = 9051;

    public static void showOrUpdate(Context context) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "锁屏与状态栏常驻日程",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("在锁屏和通知栏常驻显示当前与下一项任务，防止遗忘");
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(channel);
        }

        SharedPreferences prefs = context.getSharedPreferences(
                ScheduleWidgetPlugin.PREFS_NAME, Context.MODE_PRIVATE);

        String currentTitle = prefs.getString("currentTitle", "打开朝夕智排查看今日计划");
        String currentTimeRange = prefs.getString("currentTimeRange", "");
        String nextTitle = prefs.getString("nextTitle", "");
        String nextTime = prefs.getString("nextTime", "");
        int overdueCount = prefs.getInt("overdueCount", 0);
        int doneCount = prefs.getInt("doneCount", 0);
        int totalCount = prefs.getInt("totalCount", 0);

        String title = (overdueCount > 0 ? "[待补" + overdueCount + "项] " : "此刻：") + currentTitle;
        StringBuilder body = new StringBuilder();
        if (!currentTimeRange.isEmpty()) {
            body.append(currentTimeRange);
        }
        if (!nextTitle.isEmpty()) {
            if (body.length() > 0) body.append("  |  ");
            body.append("下一项 ").append(nextTime).append(" ").append(nextTitle);
        }
        if (totalCount > 0) {
            body.append("  (").append(doneCount).append("/").append(totalCount).append(")");
        }

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                context, 1, launchIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_rhythm)
                .setContentTitle(title)
                .setContentText(body.toString())
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(pendingIntent);

        try {
            nm.notify(NOTIFICATION_ID, builder.build());
        } catch (SecurityException ignored) {
            // POST_NOTIFICATIONS not granted yet on Android 13+
        }
    }

    public static void cancel(Context context) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(NOTIFICATION_ID);
        }
    }
}
