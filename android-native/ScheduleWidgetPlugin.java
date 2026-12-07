package com.rhythmai.smartschedule;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ScheduleWidget")
public class ScheduleWidgetPlugin extends Plugin {

    public static final String PREFS_NAME = "rhythmai_widget_prefs";

    @PluginMethod
    public void syncScheduleState(PluginCall call) {
        Context context = getContext();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();

        editor.putString("date", call.getString("date", ""));
        editor.putString("currentTitle", call.getString("currentTitle", "打开朝夕智排查看今日安排"));
        editor.putString("currentTimeRange", call.getString("currentTimeRange", "--:--"));
        editor.putString("nextTitle", call.getString("nextTitle", "暂无下一项安排"));
        editor.putString("nextTime", call.getString("nextTime", "--:--"));
        editor.putInt("overdueCount", call.getInt("overdueCount", 0));
        editor.putString("overdueTitle", call.getString("overdueTitle", ""));
        editor.putInt("doneCount", call.getInt("doneCount", 0));
        editor.putInt("totalCount", call.getInt("totalCount", 0));
        editor.putBoolean("ongoingEnabled", call.getBoolean("ongoingEnabled", true));
        editor.apply();

        // Refresh Home Screen AppWidget immediately
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName widget = new ComponentName(context, TodayScheduleWidget.class);
        int[] ids = manager.getAppWidgetIds(widget);
        if (ids != null && ids.length > 0) {
            Intent updateIntent = new Intent(context, TodayScheduleWidget.class);
            updateIntent.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
            updateIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
            context.sendBroadcast(updateIntent);
        }

        // Update Lock Screen / Status Bar Ongoing Notification
        boolean ongoingEnabled = call.getBoolean("ongoingEnabled", true);
        if (ongoingEnabled) {
            OngoingScheduleHelper.showOrUpdate(context);
        } else {
            OngoingScheduleHelper.cancel(context);
        }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearOngoingNotification(PluginCall call) {
        OngoingScheduleHelper.cancel(getContext());
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }
}
