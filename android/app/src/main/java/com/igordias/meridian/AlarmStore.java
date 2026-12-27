package com.igordias.meridian;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Guarda os alarmes agendados (para reagendar após reiniciar o aparelho) e as conclusões feitas na tela do alarme. */
final class AlarmStore {
    private static final String PREFS = "meridian_alarms";
    private static final String KEY_ALARMS = "alarms";
    private static final String KEY_COMPLETIONS = "completions";

    private AlarmStore() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static synchronized JSONObject readAlarms(Context ctx) {
        try {
            return new JSONObject(prefs(ctx).getString(KEY_ALARMS, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    static synchronized void put(Context ctx, int id, String reminderId, String title, long atMs, String color) {
        JSONObject all = readAlarms(ctx);
        try {
            JSONObject o = new JSONObject();
            o.put("id", id);
            o.put("reminderId", reminderId);
            o.put("title", title);
            o.put("atMs", atMs);
            o.put("color", color);
            all.put(String.valueOf(id), o);
            prefs(ctx).edit().putString(KEY_ALARMS, all.toString()).apply();
        } catch (JSONException ignored) {
        }
    }

    static synchronized void remove(Context ctx, int id) {
        JSONObject all = readAlarms(ctx);
        all.remove(String.valueOf(id));
        prefs(ctx).edit().putString(KEY_ALARMS, all.toString()).apply();
    }

    static synchronized List<JSONObject> all(Context ctx) {
        List<JSONObject> out = new ArrayList<>();
        JSONObject all = readAlarms(ctx);
        JSONArray names = all.names();
        if (names == null) return out;
        for (int i = 0; i < names.length(); i++) {
            JSONObject o = all.optJSONObject(names.optString(i));
            if (o != null) out.add(o);
        }
        return out;
    }

    static synchronized void addCompletion(Context ctx, String reminderId) {
        if (reminderId == null || reminderId.isEmpty()) return;
        try {
            JSONArray arr = new JSONArray(prefs(ctx).getString(KEY_COMPLETIONS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                if (reminderId.equals(arr.optString(i))) return;
            }
            arr.put(reminderId);
            prefs(ctx).edit().putString(KEY_COMPLETIONS, arr.toString()).apply();
        } catch (JSONException ignored) {
        }
    }

    static synchronized List<String> takeCompletions(Context ctx) {
        List<String> out = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(prefs(ctx).getString(KEY_COMPLETIONS, "[]"));
            for (int i = 0; i < arr.length(); i++) out.add(arr.optString(i));
        } catch (JSONException ignored) {
        }
        prefs(ctx).edit().putString(KEY_COMPLETIONS, "[]").apply();
        return out;
    }
}
