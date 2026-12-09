package com.viluong.ai.business;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.net.URLEncoder;
import java.util.List;

@CapacitorPlugin(name = "ViLuongBridge")
public class ViLuongBridgePlugin extends Plugin {

    @PluginMethod
    public void startForegroundAssistant(PluginCall call) {
        Context ctx = getContext();
        Intent intent = new Intent(ctx, AiForegroundService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ctx.startForegroundService(intent);
        } else {
            ctx.startService(intent);
        }
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void speakText(PluginCall call) {
        String text = call.getString("text", "");
        boolean interrupt = Boolean.TRUE.equals(call.getBoolean("interrupt", true));
        Intent intent = new Intent(getContext(), AiForegroundService.class);
        intent.setAction(AiForegroundService.ACTION_SPEAK_TEXT);
        intent.putExtra("text", text);
        intent.putExtra("interrupt", interrupt);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getContext().startForegroundService(intent);
        } else {
            getContext().startService(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void stopSpeak(PluginCall call) {
        Intent intent = new Intent(getContext(), AiForegroundService.class);
        intent.setAction(AiForegroundService.ACTION_STOP_SPEAK);
        getContext().startService(intent);
        call.resolve();
    }

    @PluginMethod
    public void repeatLastNotificationTenTimes(PluginCall call) {
        AiForegroundService.repeatLastTenTimes(getContext());
        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("lastLog", AiForegroundService.getLastLogLine());
        call.resolve(ret);
    }

    @PluginMethod
    public void getInstalledAppsWithIcons(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        List<ApplicationInfo> apps = pm.getInstalledApplications(PackageManager.GET_META_DATA);
        JSArray arr = new JSArray();
        for (ApplicationInfo app : apps) {
            try {
                String pkg = app.packageName;
                CharSequence labelCs = pm.getApplicationLabel(app);
                String name = labelCs != null ? labelCs.toString() : pkg;
                boolean isSystem = (app.flags & ApplicationInfo.FLAG_SYSTEM) != 0;
                Drawable icon = pm.getApplicationIcon(app);
                String iconBase64 = drawableToBase64(icon);

                JSObject item = new JSObject();
                item.put("packageName", pkg);
                item.put("appName", name);
                item.put("isSystem", isSystem);
                item.put("iconBase64", iconBase64);
                arr.put(item);
            } catch (Exception ignored) {
            }
        }
        JSObject ret = new JSObject();
        ret.put("apps", arr);
        call.resolve(ret);
    }

    private String drawableToBase64(Drawable drawable) {
        if (drawable == null) return "";
        Bitmap bitmap;
        if (drawable instanceof android.graphics.drawable.BitmapDrawable && ((android.graphics.drawable.BitmapDrawable) drawable).getBitmap() != null) {
            bitmap = Bitmap.createScaledBitmap(((android.graphics.drawable.BitmapDrawable) drawable).getBitmap(), 96, 96, true);
        } else {
            bitmap = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bitmap);
            drawable.setBounds(0, 0, canvas.getWidth(), canvas.getHeight());
            drawable.draw(canvas);
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        bitmap.compress(Bitmap.CompressFormat.PNG, 85, out);
        return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    @PluginMethod
    public void getLocationStatus(PluginCall call) {
        LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        boolean enabled = false;
        if (lm != null) {
            enabled = lm.isProviderEnabled(LocationManager.GPS_PROVIDER) || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        }
        JSObject ret = new JSObject();
        ret.put("enabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void openLocationSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void openGoogleMapsDirections(PluginCall call) {
        try {
            String origin = call.getString("origin", "");
            String destination = call.getString("destination", "");
            String mode = call.getString("mode", "driving");
            String url = "https://www.google.com/maps/dir/?api=1"
                    + "&destination=" + URLEncoder.encode(destination, "UTF-8")
                    + "&travelmode=" + URLEncoder.encode(mode, "UTF-8")
                    + (origin != null && !origin.isEmpty() ? "&origin=" + URLEncoder.encode(origin, "UTF-8") : "");

            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.setPackage("com.google.android.apps.maps");
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (Exception e) {
            Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse("https://maps.google.com/?q=" + Uri.encode(call.getString("destination", ""))));
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(fallback);
        }
        call.resolve();
    }

    @PluginMethod
    public void playYouTubeQueryDirect(PluginCall call) {
        String query = call.getString("query", "");
        try {
            Intent appIntent = new Intent(Intent.ACTION_SEARCH);
            appIntent.setPackage("com.google.android.youtube");
            appIntent.putExtra("query", query);
            appIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(appIntent);
        } catch (Exception e) {
            Intent webIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.youtube.com/results?search_query=" + Uri.encode(query)));
            webIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(webIntent);
        }
        call.resolve();
    }

    @PluginMethod
    public void saveJpgToGallery(PluginCall call) {
        String fileName = call.getString("fileName", "Phieu_Don.jpg");
        String base64Data = call.getString("base64", "");
        try {
            byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
            ContentResolver resolver = getContext().getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME, fileName);
            values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/ViLuongBusiness");
            }
            Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (uri != null) {
                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os != null) os.write(bytes);
                }
            }
            JSObject ret = new JSObject();
            ret.put("ok", uri != null);
            ret.put("uri", uri != null ? uri.toString() : "");
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Lưu JPG thất bại: " + e.getMessage());
        }
    }

    @PluginMethod
    public void savePdfToDownloads(PluginCall call) {
        String fileName = call.getString("fileName", "Phieu_Don.pdf");
        String base64Data = call.getString("base64", "");
        try {
            byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
            ContentResolver resolver = getContext().getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
            values.put(MediaStore.Downloads.MIME_TYPE, "application/pdf");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            }
            Uri collection = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? MediaStore.Downloads.EXTERNAL_CONTENT_URI
                    : MediaStore.Files.getContentUri("external");
            Uri uri = resolver.insert(collection, values);
            if (uri != null) {
                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os != null) os.write(bytes);
                }
            }
            JSObject ret = new JSObject();
            ret.put("ok", uri != null);
            ret.put("uri", uri != null ? uri.toString() : "");
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Lưu PDF thất bại: " + e.getMessage());
        }
    }

    @PluginMethod
    public void checkRealNetworkStatus(PluginCall call) {
        ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        boolean online = false;
        String transport = "none";
        if (cm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Network active = cm.getActiveNetwork();
            if (active != null) {
                NetworkCapabilities caps = cm.getNetworkCapabilities(active);
                if (caps != null && (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET))) {
                    online = true;
                    if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) transport = "wifi";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) transport = "cellular";
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("online", online);
        ret.put("transport", transport);
        call.resolve(ret);
    }
}
