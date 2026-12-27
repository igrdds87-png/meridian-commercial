package com.igordias.meridian;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.List;

@CapacitorPlugin(name = "MeridianAlarm")
public class MeridianAlarmPlugin extends Plugin {

    @PluginMethod
    public void schedule(PluginCall call) {
        Integer id = call.getInt("id");
        Long atMs = call.getLong("atMs");
        if (id == null || atMs == null) { call.reject("id e atMs são obrigatórios"); return; }
        AlarmScheduler.schedule(getContext(), id, call.getString("reminderId", ""),
                call.getString("title", ""), atMs, call.getString("color", "#525866"));
        call.resolve();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        Integer id = call.getInt("id");
        if (id != null) AlarmScheduler.cancel(getContext(), id);
        call.resolve();
    }

    @PluginMethod
    public void takeCompletions(PluginCall call) {
        List<String> ids = AlarmStore.takeCompletions(getContext());
        JSArray arr = new JSArray();
        for (String s : ids) arr.put(s);
        JSObject o = new JSObject();
        o.put("ids", arr);
        call.resolve(o);
    }

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        boolean exact = true;
        boolean full = true;
        if (Build.VERSION.SDK_INT >= 31) {
            AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            exact = am != null && am.canScheduleExactAlarms();
        }
        if (Build.VERSION.SDK_INT >= 34) {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            full = nm != null && nm.canUseFullScreenIntent();
        }
        JSObject o = new JSObject();
        o.put("exactAlarm", exact);
        o.put("fullScreen", full);
        call.resolve(o);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        String kind = call.getString("kind", "exact");
        Context c = getContext();
        try {
            Intent i;
            if ("fullScreen".equals(kind) && Build.VERSION.SDK_INT >= 34) {
                i = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + c.getPackageName()));
            } else if (Build.VERSION.SDK_INT >= 31) {
                i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + c.getPackageName()));
            } else {
                i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + c.getPackageName()));
            }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Exception ignored) {
        }
        call.resolve();
    }
}
