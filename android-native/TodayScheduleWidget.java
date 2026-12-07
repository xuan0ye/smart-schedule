package com.rhythmai.smartschedule;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;

public class TodayScheduleWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId);
        }
    }

    public static void updateWidget(Context context, AppWidgetManager manager, int widgetId) {
        SharedPreferences prefs = context.getSharedPreferences(
                ScheduleWidgetPlugin.PREFS_NAME, Context.MODE_PRIVATE);

        String currentTitle = prefs.getString("currentTitle", "打开朝夕智排 · 录入昨晚睡眠");
        String currentTimeRange = prefs.getString("currentTimeRange", "AI 昼夜节律动态日程");
        String nextTitle = prefs.getString("nextTitle", "点击进入今日时间表");
        String nextTime = prefs.getString("nextTime", "--:--");
        int overdueCount = prefs.getInt("overdueCount", 0);
        int doneCount = prefs.getInt("doneCount", 0);
        int totalCount = prefs.getInt("totalCount", 0);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_today_schedule);
        views.setTextViewText(R.id.widget_current_title, currentTitle);
        views.setTextViewText(R.id.widget_time_range, currentTimeRange);
        views.setTextViewText(R.id.widget_progress, doneCount + "/" + totalCount);
        views.setTextViewText(R.id.widget_next_line, "下一项 " + nextTime + " · " + nextTitle);

        if (overdueCount > 0) {
            views.setViewVisibility(R.id.widget_overdue_badge, View.VISIBLE);
            views.setTextViewText(R.id.widget_overdue_badge, "待补 " + overdueCount + " 项");
        } else {
            views.setViewVisibility(R.id.widget_overdue_badge, View.GONE);
        }

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                context, 0, launchIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, pendingIntent);

        manager.updateAppWidget(widgetId, views);
    }
}
