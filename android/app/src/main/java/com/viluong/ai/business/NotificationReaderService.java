package com.viluong.ai.business;

import android.app.Notification;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class NotificationReaderService extends NotificationListenerService {
    private static final long DEDUP_WINDOW_MS = 3000L;
    private static final Map<String, Long> recentDedupCache = new ConcurrentHashMap<>();
    private final Handler cleanupHandler = new Handler(Looper.getMainLooper());

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        cleanupExpiredCache();
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        Notification notification = sbn.getNotification();
        if (notification == null) return;

        String packageName = sbn.getPackageName() != null ? sbn.getPackageName() : "unknown";
        int notifId = sbn.getId();
        long postTime = sbn.getPostTime() > 0 ? sbn.getPostTime() : System.currentTimeMillis();

        Bundle extras = notification.extras;
        CharSequence titleCs = extras != null ? extras.getCharSequence(Notification.EXTRA_TITLE) : "";
        CharSequence textCs = extras != null ? extras.getCharSequence(Notification.EXTRA_BIG_TEXT) : null;
        if (textCs == null || textCs.length() == 0) {
            textCs = extras != null ? extras.getCharSequence(Notification.EXTRA_TEXT) : "";
        }

        String title = titleCs != null ? titleCs.toString().trim() : "";
        String text = textCs != null ? textCs.toString().trim() : "";
        String content = (!title.isEmpty() && !text.isEmpty())
                ? (title + ": " + text)
                : (!text.isEmpty() ? text : title);

        if (content.isEmpty()) return;

        long now = System.currentTimeMillis();
        cleanupExpiredCache();

        // Chỉ chặn trùng trong 3 giây cho cùng 1 id + cùng 1 nội dung
        String idContentKey = packageName + "|" + notifId + "|" + content;
        Long lastSeen = recentDedupCache.get(idContentKey);
        if (lastSeen != null && (now - lastSeen) <= DEDUP_WINDOW_MS) {
            return;
        }
        recentDedupCache.put(idContentKey, now);
        cleanupHandler.postDelayed(this::cleanupExpiredCache, DEDUP_WINDOW_MS + 100L);

        // Mỗi thông báo mới có key riêng = packageName + id + postTime + text
        String uniqueNotificationKey = packageName + "_" + notifId + "_" + postTime + "_" + content.hashCode();
        String appLabel = resolveAppLabel(packageName);
        String timeStr = new SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(new Date(postTime));
        String logLine = "Đã nhận thông báo: " + appLabel + " - " + content + " - " + timeStr;

        Intent broadcast = new Intent("com.viluong.ai.business.ACTION_NEW_NOTIFICATION");
        broadcast.setPackage(getPackageName());
        broadcast.putExtra("uniqueKey", uniqueNotificationKey);
        broadcast.putExtra("packageName", packageName);
        broadcast.putExtra("appName", appLabel);
        broadcast.putExtra("title", title);
        broadcast.putExtra("text", content);
        broadcast.putExtra("postTime", postTime);
        broadcast.putExtra("timeStr", timeStr);
        broadcast.putExtra("logLine", logLine);
        sendBroadcast(broadcast);

        AiForegroundService.enqueueNotificationSpeech(getApplicationContext(), appLabel, content, logLine);
    }

    private void cleanupExpiredCache() {
        long now = System.currentTimeMillis();
        Iterator> it = recentDedupCache.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, Long> entry = it.next();
            if (now - entry.getValue() > DEDUP_WINDOW_MS) {
                it.remove();
            }
        }
    }

    private String resolveAppLabel(String pkg) {
        try {
            android.content.pm.PackageManager pm = getPackageManager();
            android.content.pm.ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
            CharSequence label = pm.getApplicationLabel(info);
            return label != null ? label.toString() : pkg;
        } catch (Exception e) {
            return pkg;
        }
    }
}
