package com.igordias.meridian;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import androidx.core.content.ContextCompat;

public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (intent == null || !AlarmScheduler.ACTION_FIRE.equals(intent.getAction())) return;

        int id = intent.getIntExtra("id", 0);
        AlarmStore.remove(ctx, id);

        Intent svc = new Intent(ctx, AlarmService.class);
        svc.setAction(AlarmService.ACTION_START);
        svc.putExtra("id", id);
        svc.putExtra("reminderId", intent.getStringExtra("reminderId"));
        svc.putExtra("title", intent.getStringExtra("title"));
        svc.putExtra("atMs", intent.getLongExtra("atMs", System.currentTimeMillis()));
        svc.putExtra("color", intent.getStringExtra("color"));
        try {
            ContextCompat.startForegroundService(ctx, svc);
        } catch (Exception e) {
            AlarmService.postPlainNotification(ctx, svc, false);
        }
    }
}
