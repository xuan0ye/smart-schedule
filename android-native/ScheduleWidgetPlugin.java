package com.rhythmai.smartschedule;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

@CapacitorPlugin(name = "ScheduleWidget")
public class ScheduleWidgetPlugin extends Plugin {

    public static final String PREFS_NAME = "rhythmai_widget_prefs";

    @PluginMethod
    public void syncScheduleState(PluginCall call) {
        Context context = getContext();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();

        editor.putString("date", call.getString("date", ""));
        editor.putString("themeId", call.getString("themeId", "paper"));
        editor.putString("targetBedTime", call.getString("targetBedTime", "23:30"));
        editor.putString("itemsJson", call.getString("itemsJson", "[]"));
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

        TodayScheduleWidget.refreshAllWidgets(context);
        TodayScheduleWidget.scheduleNextBoundaryAlarm(context);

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
    public void requestPinWidget(PluginCall call) {
        Context context = getContext();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName provider = new ComponentName(context, TodayScheduleWidget.class);
        int[] existingIds = manager.getAppWidgetIds(provider);
        int widgetCount = existingIds != null ? existingIds.length : 0;

        boolean supported = false;
        boolean requested = false;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            supported = manager.isRequestPinAppWidgetSupported();
            if (supported) {
                requested = manager.requestPinAppWidget(provider, null, null);
            }
        }

        JSObject ret = new JSObject();
        ret.put("supported", supported);
        ret.put("requested", requested);
        ret.put("widgetCount", widgetCount);
        call.resolve(ret);
    }

    @PluginMethod
    public void getWidgetStatus(PluginCall call) {
        Context context = getContext();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName provider = new ComponentName(context, TodayScheduleWidget.class);
        int[] existingIds = manager.getAppWidgetIds(provider);
        int widgetCount = existingIds != null ? existingIds.length : 0;
        boolean pinSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && manager.isRequestPinAppWidgetSupported();

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSArray completedIds = new JSArray();
        try {
            JSONArray raw = new JSONArray(prefs.getString("pendingCompletedJson", "[]"));
            for (int i = 0; i < raw.length(); i++) {
                completedIds.put(raw.optString(i));
            }
            if (Boolean.TRUE.equals(call.getBoolean("consumeCompleted", false)) && raw.length() > 0) {
                prefs.edit().putString("pendingCompletedJson", "[]").apply();
            }
        } catch (Exception ignored) {
        }

        JSObject ret = new JSObject();
        ret.put("widgetCount", widgetCount);
        ret.put("pinSupported", pinSupported);
        ret.put("completedIds", completedIds);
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
