package com.igordias.meridian;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.speech.tts.TextToSpeech;

import java.util.Locale;

/** Toca o som, vibra, fala o título e mantém a notificação de tela cheia do alarme. */
public class AlarmService extends Service {
    static final String ACTION_START = "com.igordias.meridian.ALARM_START";
    static final String ACTION_STOP = "com.igordias.meridian.ALARM_STOP";
    static final String CHANNEL_ID = "meridian_alarm";
    private static final long MAX_RING_MS = 90_000L;

    private MediaPlayer player;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String spokenText = "";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable repeatSpeech = new Runnable() {
        @Override public void run() {
            speak();
            handler.postDelayed(this, 9000);
        }
    };

    static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Alarme de lembretes", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Tela cheia com som para lembretes com horário");
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
    }

    static Notification buildNotification(Context ctx, Intent src) {
        ensureChannel(ctx);
        Intent act = new Intent(ctx, AlarmActivity.class);
        act.putExtras(src);
        act.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int id = src.getIntExtra("id", 1);
        PendingIntent full = PendingIntent.getActivity(ctx, id, act, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String title = src.getStringExtra("title");
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(ctx, CHANNEL_ID)
                : new Notification.Builder(ctx);
        b.setSmallIcon(ctx.getApplicationInfo().icon)
                .setContentTitle("Lembrete")
                .setContentText(title == null ? "" : title)
                .setCategory(Notification.CATEGORY_ALARM)
                .setOngoing(true)
                .setAutoCancel(false)
                .setContentIntent(full)
                .setFullScreenIntent(full, true);
        return b.build();
    }

    /** Se não for possível iniciar o serviço em primeiro plano, ao menos mostra a notificação de tela cheia. */
    static void postPlainNotification(Context ctx, Intent src, boolean ignored) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(src.getIntExtra("id", 1), buildNotification(ctx, src));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) { stopSelf(); return START_NOT_STICKY; }
        if (ACTION_STOP.equals(intent.getAction())) { shutdown(); return START_NOT_STICKY; }

        Notification n = buildNotification(this, intent);
        int nid = intent.getIntExtra("id", 1);
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(nid, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(nid, n);
        }

        spokenText = "Lembrete. " + (intent.getStringExtra("title") == null ? "" : intent.getStringExtra("title"));
        startSound();
        startVibration();
        startSpeech();
        handler.postDelayed(this::shutdown, MAX_RING_MS);
        return START_NOT_STICKY;
    }

    private void startSound() {
        try {
            Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            player.setDataSource(this, uri);
            player.setLooping(true);
            player.prepare();
            player.start();
        } catch (Exception e) {
            player = null;
        }
    }

    private void startVibration() {
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            long[] pattern = {0, 700, 500};
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(pattern, 0));
            else v.vibrate(pattern, 0);
        } catch (Exception ignored) {
        }
    }

    private void startSpeech() {
        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS && tts != null) {
                tts.setLanguage(new Locale("pt", "BR"));
                tts.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
                ttsReady = true;
                handler.postDelayed(repeatSpeech, 1500);
            }
        });
    }

    private void speak() {
        if (ttsReady && tts != null) tts.speak(spokenText, TextToSpeech.QUEUE_FLUSH, null, "alarm");
    }

    private void shutdown() {
        handler.removeCallbacksAndMessages(null);
        try { if (player != null) { player.stop(); player.release(); } } catch (Exception ignored) {}
        player = null;
        try { if (tts != null) { tts.stop(); tts.shutdown(); } } catch (Exception ignored) {}
        tts = null;
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null) v.cancel();
        } catch (Exception ignored) {}
        stopForeground(true);
        stopSelf();
    }

    @Override public void onDestroy() { shutdown(); super.onDestroy(); }
    @Override public IBinder onBind(Intent intent) { return null; }
}
