package com.igordias.meridian;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

/** Reagenda os alarmes depois de reiniciar o aparelho ou atualizar o app. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (intent == null) return;
        String a = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a)
                && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)
                && !"android.intent.action.QUICKBOOT_POWERON".equals(a)) return;

        long now = System.currentTimeMillis();
        for (JSONObject o : AlarmStore.all(ctx)) {
            long at = o.optLong("atMs", 0);
            int id = o.optInt("id", 0);
            if (id <= 0) continue;
            if (at > now + 1000) {
                AlarmScheduler.schedule(ctx, id, o.optString("reminderId"), o.optString("title"), at, o.optString("color"));
            } else {
                AlarmStore.remove(ctx, id);
            }
        }
    }
}
