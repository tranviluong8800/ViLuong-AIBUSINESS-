package com.viluong.ai.business;

import android.app.KeyguardManager;
import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.speech.tts.TextToSpeech;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

public class NotificationReaderService extends NotificationListenerService implements TextToSpeech.OnInitListener {
    public static final String PREFS_NAME = "vl_bridge_prefs";
    public static final String KEY_MONITORED_PACKAGES = "monitored_packages";

    private static final Set<String> DEFAULT_IMPORTANT_PACKAGES = new HashSet<>(Arrays.asList(
        "com.zing.zalo",
        "com.facebook.orca",
        "com.facebook.katana",
        "com.VCB",
        "com.mbmobile",
        "vn.com.techcombank.bb.app",
        "com.mservice.momotransfer",
        "com.vnpay.bidv",
        "com.tpb.mb.gprsandroid",
        "com.vietinbank.ipay",
        "mobile.acb.com.vn",
        "com.android.mms"
    ));

    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String lastSignature = "";
    private long lastSignatureTime = 0L;

    @Override
    public void onCreate() {
        super.onCreate();
        tts = new TextToSpeech(this, this);
    }

    @Override
    public void onInit(int status) {
        if (status == TextToSpeech.SUCCESS) {
            int res = tts.setLanguage(new Locale("vi", "VN"));
            ttsReady = res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED;
        }
    }

    public static void saveMonitoredPackages(Context context, Set<String> packages) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putStringSet(KEY_MONITORED_PACKAGES, new HashSet<>(packages)).apply();
    }

    private Set<String> loadMonitoredPackages() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        Set<String> saved = prefs.getStringSet(KEY_MONITORED_PACKAGES, null);
        if (saved != null && !saved.isEmpty()) {
            return saved;
        }
        return DEFAULT_IMPORTANT_PACKAGES;
    }

    private boolean isPackageMonitored(String pkg, Set<String> monitored) {
        if (monitored.contains(pkg)) return true;
        String lower = pkg.toLowerCase(Locale.ROOT);
        return lower.contains("zalo")
            || lower.contains("vcb")
            || lower.contains("mbmobile")
            || lower.contains("techcombank")
            || lower.contains("momo")
            || lower.contains("bidv")
            || lower.contains("acb")
            || lower.contains("tpb")
            || lower.contains("vietinbank")
            || lower.equals("com.android.mms");
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;
        String pkg = sbn.getPackageName();
        if (pkg == null || pkg.equals(getPackageName())) return;

        // Skip ongoing summary / silent foreground service notifications
        if ((sbn.getNotification().flags & Notification.FLAG_ONGOING_EVENT) != 0) return;

        Bundle extras = sbn.getNotification().extras;
        if (extras == null) return;

        CharSequence titleSeq = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence bigTextSeq = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        CharSequence textSeq = extras.getCharSequence(Notification.EXTRA_TEXT);
        CharSequence subSeq = extras.getCharSequence(Notification.EXTRA_SUB_TEXT);

        String sender = titleSeq != null ? titleSeq.toString().trim() : "Thông báo";
        String message = "";
        if (bigTextSeq != null && !bigTextSeq.toString().trim().isEmpty()) {
            message = bigTextSeq.toString().trim();
        } else if (textSeq != null && !textSeq.toString().trim().isEmpty()) {
            message = textSeq.toString().trim();
        } else if (subSeq != null && !subSeq.toString().trim().isEmpty()) {
            message = subSeq.toString().trim();
        }
        if (message.isEmpty()) return;

        long now = System.currentTimeMillis();
        String signature = pkg + "|" + sender + "|" + message;
        if (signature.equals(lastSignature) && (now - lastSignatureTime) < 2500L) {
            return;
        }
        lastSignature = signature;
        lastSignatureTime = now;

        String appName = pkg;
        try {
            PackageManager pm = getPackageManager();
            appName = pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString();
        } catch (Exception ignored) {}

        Set<String> monitored = loadMonitoredPackages();
        boolean isImportantApp = isPackageMonitored(pkg, monitored);
        if (!isImportantApp) return;

        ViLuongBridgePlugin.emitNotificationEvent(pkg, appName, sender, message);

        KeyguardManager km = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        boolean isLocked = km != null && km.isKeyguardLocked();
        boolean speakInService = !ViLuongBridgePlugin.isAppInForeground() || isLocked;

        if (speakInService && ttsReady) {
            String spoken = "Thông báo từ " + appName + ". " + sender + ": " + message;
            tts.speak(spoken, TextToSpeech.QUEUE_ADD, null, "notif_" + now);
        }
    }

    @Override
    public void onDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
        }
        super.onDestroy();
    }
}
