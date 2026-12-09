package com.viluong.ai.business;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.util.ArrayDeque;
import java.util.Locale;
import java.util.Queue;
import java.util.UUID;

public class AiForegroundService extends Service implements TextToSpeech.OnInitListener {
    public static final String CHANNEL_ID = "viluong_ai_fg_channel";
    public static final String ACTION_SPEAK_TEXT = "com.viluong.ai.business.ACTION_SPEAK_TEXT";
    public static final String ACTION_STOP_SPEAK = "com.viluong.ai.business.ACTION_STOP_SPEAK";
    public static final String ACTION_REPEAT_LAST_10 = "com.viluong.ai.business.ACTION_REPEAT_LAST_10";

    private static final Queue<String> speechQueue = new ArrayDeque<>();
    private static String lastSpokenText = "";
    private static String lastLogLine = "";

    private TextToSpeech tts;
    private boolean ttsReady = false;
    private boolean isSpeakingItem = false;

    public static void enqueueNotificationSpeech(Context ctx, String appName, String content, String logLine) {
        lastLogLine = logLine;
        String spoken = appName + " báo: " + content;
        lastSpokenText = spoken;
        Intent intent = new Intent(ctx, AiForegroundService.class);
        intent.setAction(ACTION_SPEAK_TEXT);
        intent.putExtra("text", spoken);
        intent.putExtra("interrupt", true);
        startServiceSafe(ctx, intent);
    }

    public static void repeatLastTenTimes(Context ctx) {
        if (lastSpokenText == null || lastSpokenText.trim().isEmpty()) {
            lastSpokenText = "Chưa có thông báo nào để đọc lại.";
        }
        Intent intent = new Intent(ctx, AiForegroundService.class);
        intent.setAction(ACTION_REPEAT_LAST_10);
        startServiceSafe(ctx, intent);
    }

    public static String getLastLogLine() {
        return lastLogLine;
    }

    private static void startServiceSafe(Context ctx, Intent intent) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(intent);
            } else {
                ctx.startService(intent);
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        startForeground(1001, buildForegroundNotification("VĨ LƯƠNG BUSINESS đang chạy nền"));
        tts = new TextToSpeech(this, this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String action = intent.getAction();
            if (ACTION_STOP_SPEAK.equals(action)) {
                synchronized (speechQueue) {
                    speechQueue.clear();
                }
                if (tts != null) {
                    tts.stop();
                }
                isSpeakingItem = false;
                return START_STICKY;
            }
            if (ACTION_REPEAT_LAST_10.equals(action)) {
                synchronized (speechQueue) {
                    speechQueue.clear();
                    for (int i = 0; i < 10; i++) {
                        speechQueue.offer(lastSpokenText);
                    }
                }
                if (tts != null) {
                    tts.stop();
                }
                isSpeakingItem = false;
                drainNextQueueItem();
                return START_STICKY;
            }
            String text = intent.getStringExtra("text");
            boolean interrupt = intent.getBooleanExtra("interrupt", true);
            if (text != null && !text.trim().isEmpty()) {
                lastSpokenText = text.trim();
                synchronized (speechQueue) {
                    if (interrupt) {
                        // Dừng tin đang đọc dở và đưa tin mới lên đầu hàng đợi
                        ArrayDeque<String> rebuilt = new ArrayDeque<>();
                        rebuilt.offer(text.trim());
                        rebuilt.addAll(speechQueue);
                        speechQueue.clear();
                        speechQueue.addAll(rebuilt);
                    } else {
                        speechQueue.offer(text.trim());
                    }
                }
                if (interrupt && tts != null) {
                    tts.stop();
                    isSpeakingItem = false;
                }
                drainNextQueueItem();
            }
        }
        return START_STICKY;
    }

    @Override
    public void onInit(int status) {
        if (status == TextToSpeech.SUCCESS && tts != null) {
            int res = tts.setLanguage(new Locale("vi", "VN"));
            if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                tts.setLanguage(Locale.getDefault());
            }
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String utteranceId) {
                    isSpeakingItem = true;
                }

                @Override
                public void onDone(String utteranceId) {
                    isSpeakingItem = false;
                    drainNextQueueItem();
                }

                @Override
                public void onError(String utteranceId) {
                    isSpeakingItem = false;
                    drainNextQueueItem();
                }
            });
            ttsReady = true;
            drainNextQueueItem();
        }
    }

    private void drainNextQueueItem() {
        if (!ttsReady || tts == null || isSpeakingItem) return;
        String nextText;
        synchronized (speechQueue) {
            nextText = speechQueue.poll();
        }
        if (nextText == null || nextText.isEmpty()) return;

        isSpeakingItem = true;
        tts.stop();
        String utteranceId = "utt_" + UUID.randomUUID();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            Bundle params = new Bundle();
            params.putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, utteranceId);
            tts.speak(nextText, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
        } else {
            tts.speak(nextText, TextToSpeech.QUEUE_FLUSH, null);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Dịch vụ Trợ lý & Đọc thông báo",
                    NotificationManager.IMPORTANCE_LOW
            );
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildForegroundNotification(String contentText) {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        return builder
                .setContentTitle("VĨ LƯƠNG BUSINESS")
                .setContentText(contentText)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setOngoing(true)
                .build();
    }

    @Override
    public void onDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
