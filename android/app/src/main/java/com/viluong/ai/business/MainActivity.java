package com.viluong.ai.business;

import android.app.KeyguardManager;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    public static final String EXTRA_LOCK_SCREEN_WAKE = "vl_lock_screen_wake";
    public static final String EXTRA_WAKE_WORD_DETECTED = "vl_wake_word_detected";
    public static final String EXTRA_WAKE_REMAINDER = "vl_wake_remainder";

    public void setLockScreenOverlayActive(boolean active) {
        runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                setShowWhenLocked(active);
                setTurnScreenOn(active);
            } else {
                if (active) {
                    getWindow().addFlags(
                        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                            | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                    );
                } else {
                    getWindow().clearFlags(
                        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                            | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                    );
                }
            }
        });
    }

    private void configureRealSystemBars() {
        Window window = getWindow();
        if (window == null) return;
        WindowCompat.setDecorFitsSystemWindows(window, true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            window.setStatusBarColor(Color.parseColor("#0F172A"));
            window.setNavigationBarColor(Color.parseColor("#0F172A"));
        }
        View decorView = window.getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (view, windowInsets) -> {
                Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentView);
        }
    }

    private void handleWakeIntent(Intent intent) {
        if (intent != null && intent.getBooleanExtra(EXTRA_LOCK_SCREEN_WAKE, false)) {
            KeyguardManager km = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
            boolean isLocked = km != null && km.isKeyguardLocked();
            boolean wakeDetected = intent.getBooleanExtra(EXTRA_WAKE_WORD_DETECTED, false);
            String wakeRemainder = intent.getStringExtra(EXTRA_WAKE_REMAINDER);
            setLockScreenOverlayActive(isLocked);
            ViLuongBridgePlugin.emitLockScreenWakeEvent(isLocked, wakeDetected, wakeRemainder);
        } else {
            setLockScreenOverlayActive(false);
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ViLuongBridgePlugin.class);
        super.onCreate(savedInstanceState);
        configureRealSystemBars();
        setLockScreenOverlayActive(false);

        // Start 24/7 foreground service for Chinese ROM keep-alive & lock-screen wake word
        try {
            Intent serviceIntent = new Intent(this, AiForegroundService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(serviceIntent);
            } else {
                startService(serviceIntent);
            }
        } catch (Exception ignored) {
            // Avoid ForegroundServiceStartNotAllowedException crash on strict OEM ROMs
        }

        handleWakeIntent(getIntent());
    }

    @Override
    public void onResume() {
        super.onResume();
        ViLuongBridgePlugin.setAppInForeground(true);
    }

    @Override
    public void onPause() {
        ViLuongBridgePlugin.setAppInForeground(false);
        super.onPause();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleWakeIntent(intent);
    }
}
