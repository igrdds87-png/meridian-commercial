package com.igordias.meridian;

import android.app.Activity;
import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Tela cheia do alarme: cor da lista, título grande, Concluir e X. */
public class AlarmActivity extends Activity {
    private int alarmId;
    private String reminderId;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null) km.requestDismissKeyguard(this, null);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                    | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        Intent in = getIntent();
        alarmId = in.getIntExtra("id", 0);
        reminderId = in.getStringExtra("reminderId");
        String title = in.getStringExtra("title");
        long atMs = in.getLongExtra("atMs", System.currentTimeMillis());
        int bg;
        try { bg = Color.parseColor(in.getStringExtra("color")); } catch (Exception e) { bg = Color.parseColor("#525866"); }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(bg);
        int pad = dp(28);
        root.setPadding(pad, dp(72), pad, dp(48));

        TextView hora = new TextView(this);
        hora.setText(new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(atMs)));
        hora.setTextColor(Color.WHITE);
        hora.setTextSize(56);
        hora.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        hora.setGravity(Gravity.CENTER);
        root.addView(hora);

        TextView tit = new TextView(this);
        tit.setText(title == null ? "" : title);
        tit.setTextColor(Color.WHITE);
        tit.setTextSize(28);
        tit.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        tit.setGravity(Gravity.CENTER);
        tit.setPadding(0, dp(24), 0, 0);
        LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(-1, 0, 1f);
        tit.setLayoutParams(tp);
        tit.setGravity(Gravity.CENTER);
        root.addView(tit);

        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER);

        Button x = pill("X", false, bg);
        Button ok = pill("Concluir", true, bg);
        LinearLayout.LayoutParams lx = new LinearLayout.LayoutParams(0, dp(56), 1f);
        lx.rightMargin = dp(8);
        LinearLayout.LayoutParams lo = new LinearLayout.LayoutParams(0, dp(56), 2f);
        lo.leftMargin = dp(8);
        row.addView(x, lx);
        row.addView(ok, lo);
        root.addView(row, new LinearLayout.LayoutParams(-1, -2));

        x.setOnClickListener(v -> finishAlarm(false));
        ok.setOnClickListener(v -> finishAlarm(true));
        setContentView(root);
    }

    private Button pill(String text, boolean filled, int bg) {
        Button bt = new Button(this);
        bt.setText(text);
        bt.setAllCaps(false);
        bt.setTextSize(18);
        bt.setStateListAnimator(null);
        GradientDrawable d = new GradientDrawable();
        d.setCornerRadius(dp(28));
        if (filled) {
            d.setColor(Color.WHITE);
            bt.setTextColor(bg);
        } else {
            d.setColor(Color.TRANSPARENT);
            d.setStroke(dp(2), Color.WHITE);
            bt.setTextColor(Color.WHITE);
        }
        bt.setBackground(d);
        return bt;
    }

    private void finishAlarm(boolean done) {
        if (done) AlarmStore.addCompletion(this, reminderId);
        Intent stop = new Intent(this, AlarmService.class);
        stop.setAction(AlarmService.ACTION_STOP);
        try { startService(stop); } catch (Exception ignored) {}
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(alarmId);
        finish();
    }

    @Override public void onBackPressed() { /* só X ou Concluir encerram */ }

    private int dp(int v) { return (int) (v * getResources().getDisplayMetrics().density); }
}
