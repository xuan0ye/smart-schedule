package com.rhythmai.smartschedule;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;

public class TodayScheduleWidget extends AppWidgetProvider {

    public static final String ACTION_WIDGET_REFRESH = "com.rhythmai.smartschedule.ACTION_WIDGET_REFRESH";
    public static final String ACTION_COMPLETE_TASK = "com.rhythmai.smartschedule.ACTION_COMPLETE_TASK";
    public static final String EXTRA_TASK_ID = "task_id";
    private static final int ALARM_REQ_CODE = 9052;

    static class LiveSnapshot {
        String headerLabel = "朝夕智排 · 此刻";
        String currentTaskId = "";
        String currentTitle = "打开朝夕智排查看今日安排";
        String currentTimeRange = "点击录入睡眠并生成计划";
        String nextLine = "点击打开应用";
        int overdueCount = 0;
        int doneCount = 0;
        int totalCount = 0;
        boolean hasCompletableTask = false;
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId);
        }
        scheduleNextBoundaryAlarm(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();

        if (ACTION_COMPLETE_TASK.equals(action)) {
            String taskId = intent.getStringExtra(EXTRA_TASK_ID);
            if (taskId != null && !taskId.isEmpty()) {
                markTaskDoneInPrefs(context, taskId);
            }
            refreshAllWidgets(context);
            OngoingScheduleHelper.showOrUpdateIfEnabled(context);
            scheduleNextBoundaryAlarm(context);
        } else if (ACTION_WIDGET_REFRESH.equals(action)
                || Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_DATE_CHANGED.equals(action)) {
            refreshAllWidgets(context);
            OngoingScheduleHelper.showOrUpdateIfEnabled(context);
            scheduleNextBoundaryAlarm(context);
        }
    }

    public static void refreshAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName provider = new ComponentName(context, TodayScheduleWidget.class);
        int[] ids = manager.getAppWidgetIds(provider);
        if (ids != null) {
            for (int id : ids) {
                updateWidget(context, manager, id);
            }
        }
    }

    private static int parseMinutes(String hhmm) {
        if (hhmm == null || !hhmm.contains(":")) return -1;
        try {
            String[] parts = hhmm.split(":");
            int h = Integer.parseInt(parts[0].trim());
            int m = Integer.parseInt(parts[1].trim());
            return h * 60 + m;
        } catch (Exception e) {
            return -1;
        }
    }

    private static int clockMinutes(Calendar time) {
        return time.get(Calendar.HOUR_OF_DAY) * 60 + time.get(Calendar.MINUTE);
    }

    private static int planMinutes(String time, int cutoff) {
        int minutes = parseMinutes(time);
        return minutes >= 0 && minutes < cutoff ? minutes + 1440 : minutes;
    }

    private static int planStart(JSONObject item, int cutoff) {
        return planMinutes(item.optString("startTime", ""), cutoff);
    }

    private static int planEnd(JSONObject item, int start, int cutoff) {
        int end = planMinutes(item.optString("endTime", ""), cutoff);
        if (start < 0 || end < 0) return -1;
        return end > start ? end : end + 1440;
    }

    private static boolean comesBefore(JSONObject item, JSONObject other, int cutoff) {
        if (other == null) return true;
        int start = planStart(item, cutoff);
        int otherStart = planStart(other, cutoff);
        return start < otherStart || (start == otherStart &&
                planEnd(item, start, cutoff) < planEnd(other, otherStart, cutoff));
    }

    private static String displayStart(String time, int cutoff) {
        return planMinutes(time, cutoff) >= 1440 ? "次日 " + time : time;
    }

    private static JSONArray readItems(String itemsJson) {
        try {
            return new JSONArray(itemsJson);
        } catch (Exception ignored) {
            return new JSONArray();
        }
    }

    private static int nowPlanMinutes(SharedPreferences prefs, Calendar now, JSONArray items) {
        String savedDate = prefs.getString("date", "");
        SimpleDateFormat formatter = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        int raw = clockMinutes(now);
        if (savedDate.isEmpty() || savedDate.equals(formatter.format(now.getTime()))) return raw;

        int cutoff = prefs.getInt("dayCutoffMin", 300);
        if (raw >= cutoff) return -1;
        Calendar yesterday = (Calendar) now.clone();
        yesterday.add(Calendar.DAY_OF_YEAR, -1);
        if (!savedDate.equals(formatter.format(yesterday.getTime()))) return -1;

        int bedtime = parseMinutes(prefs.getString("targetBedTime", "23:30"));
        if (prefs.getBoolean("hasLateBedtime", bedtime >= 0 && bedtime < cutoff)) return raw + 1440;
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null) continue;
            String status = item.optString("status", "pending");
            if (("pending".equals(status) || "in_progress".equals(status)) &&
                    planEnd(item, planStart(item, cutoff), cutoff) > 1440) return raw + 1440;
        }
        return -1;
    }

    static LiveSnapshot computeLiveSnapshot(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(
                ScheduleWidgetPlugin.PREFS_NAME, Context.MODE_PRIVATE);

        LiveSnapshot snap = new LiveSnapshot();
        String itemsJson = prefs.getString("itemsJson", "");
        JSONArray arr = readItems(itemsJson);
        int cutoff = prefs.getInt("dayCutoffMin", 300);
        String targetBedTime = prefs.getString("targetBedTime", "23:30");
        int now = nowPlanMinutes(prefs, Calendar.getInstance(), arr);

        if (now < 0) {
            snap.headerLabel = "朝夕智排 · 新的一天";
            snap.currentTitle = "早安！打开记录昨晚睡眠";
            snap.currentTimeRange = "生成今天的节律安排";
            snap.nextLine = "支持任意手表截图导入或一键打卡";
            return snap;
        }

        if (arr.length() == 0) {
            snap.currentTitle = prefs.getString("currentTitle", snap.currentTitle);
            snap.currentTimeRange = prefs.getString("currentTimeRange", snap.currentTimeRange);
            String nextTitle = prefs.getString("nextTitle", "暂无下一项");
            String nextTime = prefs.getString("nextTime", "--:--");
            snap.nextLine = "下一项 " + nextTime + " · " + nextTitle;
            snap.overdueCount = prefs.getInt("overdueCount", 0);
            snap.doneCount = prefs.getInt("doneCount", 0);
            snap.totalCount = prefs.getInt("totalCount", 0);
            return snap;
        }

        JSONObject inProgress = null;
        JSONObject currentObj = null;
        JSONObject firstOverdue = null;
        JSONObject nextObj = null;
        int overdueCount = 0;
        int doneCount = 0;
        int totalCount = 0;

        for (int i = 0; i < arr.length(); i++) {
            JSONObject item = arr.optJSONObject(i);
            if (item == null) continue;
            String status = item.optString("status", "pending");
            if ("skipped".equals(status)) continue;
            totalCount++;
            if ("done".equals(status)) {
                doneCount++;
                continue;
            }

            int s = planStart(item, cutoff);
            int e = planEnd(item, s, cutoff);
            if (e < 0) continue;
            if ("in_progress".equals(status)) {
                if (now < e && comesBefore(item, inProgress, cutoff)) inProgress = item;
            } else if (now >= s && now < e && comesBefore(item, currentObj, cutoff)) {
                currentObj = item;
            }

            if (e <= now) {
                overdueCount++;
                if (comesBefore(item, firstOverdue, cutoff)) firstOverdue = item;
            } else if ("pending".equals(status) && s > now && comesBefore(item, nextObj, cutoff)) {
                nextObj = item;
            }
        }

        snap.doneCount = doneCount;
        snap.totalCount = totalCount;
        snap.overdueCount = overdueCount;

        if (inProgress != null) currentObj = inProgress;
        JSONObject focus = currentObj != null ? currentObj : (firstOverdue != null ? firstOverdue : nextObj);
        if (focus != null) {
            snap.currentTaskId = focus.optString("id", "");
            snap.hasCompletableTask = !snap.currentTaskId.isEmpty();
            String title = focus.optString("title", "待办事项");
            String start = displayStart(focus.optString("startTime", ""), cutoff);
            String end = focus.optString("endTime", "");
            int s = planStart(focus, cutoff);
            int e = planEnd(focus, s, cutoff);

            if (currentObj != null && focus == currentObj) {
                snap.headerLabel = "正在进行";
                snap.currentTitle = title;
                int remain = Math.max(1, e - now);
                snap.currentTimeRange = start + " – " + end + " · 还剩 " + remain + " 分钟";
            } else if (firstOverdue != null && focus == firstOverdue) {
                snap.headerLabel = "⏰ 漏做提醒";
                snap.currentTitle = title;
                snap.currentTimeRange = "原定 " + start + " – " + end + " · 记得补卡";
            } else {
                snap.headerLabel = "下一项预告";
                snap.currentTitle = title;
                int waitMin = Math.max(1, s - now);
                snap.currentTimeRange = start + " – " + end + " · " + waitMin + " 分钟后";
            }

            if (nextObj != null && nextObj != focus) {
                snap.nextLine = "稍后 " + displayStart(nextObj.optString("startTime", ""), cutoff) + " · " + nextObj.optString("title", "");
            } else {
                snap.nextLine = "目标入睡 " + targetBedTime + " · 点卡片查看全天";
            }
        } else {
            snap.headerLabel = "今日完成";
            snap.currentTitle = "今天的安排都完成啦";
            snap.currentTimeRange = "争取 " + targetBedTime + " 前放松休息";
            snap.nextLine = "明天继续保持舒服的节律";
            snap.hasCompletableTask = false;
        }

        return snap;
    }

    private static void markTaskDoneInPrefs(Context context, String taskId) {
        SharedPreferences prefs = context.getSharedPreferences(
                ScheduleWidgetPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        String itemsJson = prefs.getString("itemsJson", "");
        if (itemsJson == null || itemsJson.isEmpty()) return;

        try {
            JSONArray arr = new JSONArray(itemsJson);
            boolean updated = false;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj != null && taskId.equals(obj.optString("id"))) {
                    obj.put("status", "done");
                    updated = true;
                    break;
                }
            }
            if (!updated) return;

            JSONArray pendingDone = new JSONArray(prefs.getString("pendingCompletedJson", "[]"));
            boolean alreadyQueued = false;
            for (int i = 0; i < pendingDone.length(); i++) {
                if (taskId.equals(pendingDone.optString(i))) {
                    alreadyQueued = true;
                    break;
                }
            }
            if (!alreadyQueued) {
                pendingDone.put(taskId);
            }

            prefs.edit()
                    .putString("itemsJson", arr.toString())
                    .putString("pendingCompletedJson", pendingDone.toString())
                    .apply();
        } catch (Exception ignored) {
        }
    }

    public static void scheduleNextBoundaryAlarm(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        SharedPreferences prefs = context.getSharedPreferences(
                ScheduleWidgetPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        JSONArray items = readItems(prefs.getString("itemsJson", ""));
        Calendar trigger = Calendar.getInstance();
        int rawNow = clockMinutes(trigger);
        int cutoff = prefs.getInt("dayCutoffMin", 300);
        int now = nowPlanMinutes(prefs, trigger, items);
        int nextTriggerMin = rawNow + 15;

        if (now >= 0) {
            // Recompute the active plan at midnight and when its overnight tail ends.
            int dayBoundary = now >= 1440 ? 1440 + cutoff : 1440;
            int earliest = dayBoundary;
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                String status = item.optString("status", "pending");
                if ("done".equals(status) || "skipped".equals(status)) continue;
                int start = planStart(item, cutoff);
                int end = planEnd(item, start, cutoff);
                if (start > now) earliest = Math.min(earliest, start);
                if (end > now) earliest = Math.min(earliest, end);
            }
            nextTriggerMin = Math.min(earliest, now + 15) - (now - rawNow);
        }

        trigger.add(Calendar.DAY_OF_YEAR, nextTriggerMin / 1440);
        trigger.set(Calendar.HOUR_OF_DAY, (nextTriggerMin % 1440) / 60);
        trigger.set(Calendar.MINUTE, nextTriggerMin % 60);
        trigger.set(Calendar.SECOND, 3);
        trigger.set(Calendar.MILLISECOND, 0);
        if (trigger.getTimeInMillis() <= System.currentTimeMillis()) {
            trigger.setTimeInMillis(System.currentTimeMillis() + 1_000L);
        }

        Intent refreshIntent = new Intent(context, TodayScheduleWidget.class);
        refreshIntent.setAction(ACTION_WIDGET_REFRESH);
        PendingIntent pi = PendingIntent.getBroadcast(
                context, ALARM_REQ_CODE, refreshIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger.getTimeInMillis(), pi);
                } else {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger.getTimeInMillis(), pi);
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger.getTimeInMillis(), pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, trigger.getTimeInMillis(), pi);
            }
        } catch (SecurityException e) {
            am.set(AlarmManager.RTC_WAKEUP, trigger.getTimeInMillis(), pi);
        }
    }

    public static void updateWidget(Context context, AppWidgetManager manager, int widgetId) {
        SharedPreferences prefs = context.getSharedPreferences(
                ScheduleWidgetPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        String themeId = prefs.getString("themeId", "paper");
        LiveSnapshot snap = computeLiveSnapshot(context);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_today_schedule);

        // Apply matching theme drawable & colors
        int bgRes = R.drawable.widget_bg_paper;
        int primaryText = Color.parseColor("#1C1A17");
        int secondaryText = Color.parseColor("#69645A");
        int mutedText = Color.parseColor("#8A8478");
        int accentText = Color.parseColor("#1F1D1A");

        if ("porcelain".equals(themeId)) {
            bgRes = R.drawable.widget_bg_porcelain;
            primaryText = Color.parseColor("#2A1D22");
            secondaryText = Color.parseColor("#6E545E");
            mutedText = Color.parseColor("#9B828B");
            accentText = Color.parseColor("#944058");
        } else if ("matcha".equals(themeId)) {
            bgRes = R.drawable.widget_bg_matcha;
            primaryText = Color.parseColor("#162824");
            secondaryText = Color.parseColor("#4B6761");
            mutedText = Color.parseColor("#78938D");
            accentText = Color.parseColor("#145C4E");
        } else if ("lavender".equals(themeId)) {
            bgRes = R.drawable.widget_bg_lavender;
            primaryText = Color.parseColor("#1F1B2E");
            secondaryText = Color.parseColor("#5C5476");
            mutedText = Color.parseColor("#8A83A3");
            accentText = Color.parseColor("#523E99");
        } else if ("ocean".equals(themeId)) {
            bgRes = R.drawable.widget_bg_ocean;
            primaryText = Color.parseColor("#EEF3FB");
            secondaryText = Color.parseColor("#A8B7CE");
            mutedText = Color.parseColor("#7A8CA8");
            accentText = Color.parseColor("#93C5FD");
        } else if ("amber_dark".equals(themeId)) {
            bgRes = R.drawable.widget_bg_amber;
            primaryText = Color.parseColor("#F3EFE8");
            secondaryText = Color.parseColor("#B5ABA0");
            mutedText = Color.parseColor("#8B8278");
            accentText = Color.parseColor("#EAB67C");
        }

        views.setInt(R.id.widget_root, "setBackgroundResource", bgRes);
        views.setTextColor(R.id.widget_header_label, accentText);
        views.setTextColor(R.id.widget_current_title, primaryText);
        views.setTextColor(R.id.widget_time_range, secondaryText);
        views.setTextColor(R.id.widget_next_line, mutedText);
        views.setTextColor(R.id.widget_progress, secondaryText);
        views.setTextColor(R.id.widget_btn_done, primaryText);
        views.setTextColor(R.id.widget_btn_refresh, mutedText);

        views.setTextViewText(R.id.widget_header_label, snap.headerLabel);
        views.setTextViewText(R.id.widget_current_title, snap.currentTitle);
        views.setTextViewText(R.id.widget_time_range, snap.currentTimeRange);
        views.setTextViewText(R.id.widget_progress, snap.doneCount + "/" + snap.totalCount);
        views.setTextViewText(R.id.widget_next_line, snap.nextLine);

        if (snap.overdueCount > 0) {
            views.setViewVisibility(R.id.widget_overdue_badge, View.VISIBLE);
            views.setTextViewText(R.id.widget_overdue_badge, "漏做 " + snap.overdueCount + " 项");
        } else {
            views.setViewVisibility(R.id.widget_overdue_badge, View.GONE);
        }

        // Direct "✓ 完成" check-off right on the desktop widget
        if (snap.hasCompletableTask) {
            views.setViewVisibility(R.id.widget_btn_done, View.VISIBLE);
            Intent doneIntent = new Intent(context, TodayScheduleWidget.class);
            doneIntent.setAction(ACTION_COMPLETE_TASK);
            doneIntent.putExtra(EXTRA_TASK_ID, snap.currentTaskId);
            PendingIntent donePi = PendingIntent.getBroadcast(
                    context, widgetId + 2000, doneIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            views.setOnClickPendingIntent(R.id.widget_btn_done, donePi);
        } else {
            views.setViewVisibility(R.id.widget_btn_done, View.GONE);
        }

        // Manual refresh tap
        Intent refreshIntent = new Intent(context, TodayScheduleWidget.class);
        refreshIntent.setAction(ACTION_WIDGET_REFRESH);
        PendingIntent refreshPi = PendingIntent.getBroadcast(
                context, widgetId + 3000, refreshIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_btn_refresh, refreshPi);

        // Tap anywhere else on widget opens app
        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent launchPi = PendingIntent.getActivity(
                context, 0, launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, launchPi);

        manager.updateAppWidget(widgetId, views);
    }
}
