package com.rhythmai.smartschedule;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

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
        editor.putInt("dayCutoffMin", call.getInt("dayCutoffMin", 300));
        editor.putBoolean("hasLateBedtime", call.getBoolean("hasLateBedtime", false));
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

    @PluginMethod
    public void saveBackupToDownloads(PluginCall call) {
        String filename = call.getString("filename", "RhythmAI-backup.json");
        String content = call.getString("content", "");
        Context context = getContext();

        try {
            byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
                values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);

                Uri uri = context.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    call.reject("无法在 Download 目录创建备份文件");
                    return;
                }
                try (OutputStream out = context.getContentResolver().openOutputStream(uri)) {
                    if (out == null) {
                        call.reject("无法写入备份文件");
                        return;
                    }
                    out.write(bytes);
                    out.flush();
                }
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) dir.mkdirs();
                File file = new File(dir, filename);
                try (FileOutputStream out = new FileOutputStream(file)) {
                    out.write(bytes);
                    out.flush();
                }
            }

            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("displayPath", "手机存储 / Download / " + filename);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("保存备份失败: " + e.getMessage());
        }
    }

    @PluginMethod
    public void shareBackupText(PluginCall call) {
        String title = call.getString("title", "朝夕智排数据备份");
        String content = call.getString("content", "");
        Context context = getContext();

        try {
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType("text/plain");
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, title);
            sendIntent.putExtra(Intent.EXTRA_TEXT, content);
            Intent chooser = Intent.createChooser(sendIntent, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("呼出系统分享失败: " + e.getMessage());
        }
    }
}
