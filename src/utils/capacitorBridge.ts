import { Capacitor } from '@capacitor/core';
import {
  LocalBackupFileEntry,
  MonitoredApp,
  NotificationItem,
  Order,
  Customer,
  AppSettings,
} from '../types/app';
import { formatDDMMYYYY, formatYYYYMMDD, sanitizeFileName } from './format';

export interface NativeBridgeStatus {
  isNative: boolean;
  hasViLuongBridge: boolean;
  networkOnline: boolean;
  networkType: 'wifi' | 'cellular' | 'ethernet' | 'none' | 'unknown';
  wifiStrengthPercent?: number;
  gpsEnabled: boolean;
  notificationListenerEnabled: boolean;
  batteryOptimizationIgnored: boolean;
  lastCheckedAt: string;
}

export interface GpsPositionResult {
  ok: boolean;
  lat?: number;
  lng?: number;
  accuracy?: number;
  address?: string;
  provider?: string;
  message?: string;
}

export interface SaveFileResult {
  ok: boolean;
  fileName: string;
  path: string;
  uri?: string;
  savedToDeviceStorage: boolean;
  message: string;
}

export interface DeviceContactItem {
  id: string;
  name: string;
  phone: string;
}

export interface InstalledAppScanResult {
  apps: MonitoredApp[];
  totalCount: number;
  fromNative: boolean;
}

const LOCAL_BACKUP_STORAGE_KEY = 'vl_local_backup_files_v1';
const COMMON_VIETNAM_APPS: Array<{
  packageName: string;
  name: string;
  category: MonitoredApp['category'];
  isSystem: boolean;
}> = [
  { packageName: 'com.zing.zalo', name: 'Zalo', category: 'social', isSystem: false },
  { packageName: 'com.facebook.orca', name: 'Messenger', category: 'social', isSystem: false },
  { packageName: 'com.facebook.katana', name: 'Facebook', category: 'social', isSystem: false },
  { packageName: 'com.vnpay.ewallet', name: 'Ví VNPAY', category: 'bank', isSystem: false },
  { packageName: 'com.mservice.momotransfer', name: 'MoMo', category: 'bank', isSystem: false },
  { packageName: 'vn.com.techcombank.bb.app', name: 'Techcombank Mobile', category: 'bank', isSystem: false },
  { packageName: 'com.vietinbank.ipay', name: 'VietinBank iPay', category: 'bank', isSystem: false },
  { packageName: 'com.VCB', name: 'VCB Digibank', category: 'bank', isSystem: false },
  { packageName: 'vn.com.sacombank.mbanking', name: 'Sacombank Pay', category: 'bank', isSystem: false },
  { packageName: 'mobile.acb.com.vn', name: 'ACB ONE', category: 'bank', isSystem: false },
  { packageName: 'com.google.android.gm', name: 'Gmail', category: 'business', isSystem: false },
  { packageName: 'com.google.android.apps.maps', name: 'Google Maps', category: 'system', isSystem: true },
  { packageName: 'com.google.android.youtube', name: 'YouTube', category: 'system', isSystem: false },
  { packageName: 'com.android.mms', name: 'Tin nhắn SMS', category: 'system', isSystem: true },
  { packageName: 'com.android.dialer', name: 'Điện thoại', category: 'system', isSystem: true },
];

export function getViLuongNativeBridge(): Record<string, unknown> | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const cap = w.Capacitor as Record<string, unknown> | undefined;
  const plugins = cap?.Plugins as Record<string, unknown> | undefined;
  return (
    (plugins?.ViLuongBridge as Record<string, unknown> | undefined) ||
    (w.ViLuongBridge as Record<string, unknown> | undefined) ||
    null
  );
}

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

async function callBridgeMethod(
  methodNames: string[],
  args?: Record<string, unknown>
): Promise<{ called: boolean; result: unknown }> {
  const bridge = getViLuongNativeBridge();
  if (!bridge) {
    return { called: false, result: null };
  }

  for (const name of methodNames) {
    const fn = bridge[name];
    if (typeof fn === 'function') {
      const value = await Promise.resolve(
        args !== undefined
          ? (fn as (a: Record<string, unknown>) => unknown).call(bridge, args)
          : (fn as () => unknown).call(bridge)
      );
      return { called: true, result: value };
    }
  }

  return { called: false, result: null };
}

// --- LỖI #10: Kiểm tra mạng & Wi-Fi thực tế, tránh báo sai "Wifi yếu" khi mạng đang chạy ổn định ---
export async function checkRealNetworkStatus(): Promise<{
  online: boolean;
  weakWifi: boolean;
  connectionType: 'wifi' | 'cellular' | 'ethernet' | 'none' | 'unknown';
  strengthPercent?: number;
  message: string;
}> {
  const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  let connectionType: 'wifi' | 'cellular' | 'ethernet' | 'none' | 'unknown' = browserOnline
    ? 'unknown'
    : 'none';
  let strengthPercent: number | undefined;
  let nativeOnline: boolean | undefined;

  try {
    const { called, result } = await callBridgeMethod([
      'getNetworkStatus',
      'checkNetworkStatus',
      'getConnectionInfo',
      'isNetworkAvailable',
    ]);
    if (called && result !== null && result !== undefined) {
      if (typeof result === 'boolean') {
        nativeOnline = result;
      } else if (typeof result === 'object') {
        const obj = result as Record<string, unknown>;
        if (typeof obj.online === 'boolean') nativeOnline = obj.online;
        else if (typeof obj.connected === 'boolean') nativeOnline = obj.connected;
        else if (typeof obj.isConnected === 'boolean') nativeOnline = obj.isConnected;

        const rawType = String(
          obj.type || obj.networkType || obj.connectionType || ''
        ).toLowerCase();
        if (rawType.includes('wifi')) connectionType = 'wifi';
        else if (rawType.includes('cell') || rawType.includes('mobile') || rawType.includes('4g') || rawType.includes('5g')) {
          connectionType = 'cellular';
        } else if (rawType.includes('eth')) connectionType = 'ethernet';
        else if (rawType.includes('none') || rawType.includes('offline')) connectionType = 'none';

        if (typeof obj.rssi === 'number' && Number.isFinite(obj.rssi)) {
          // Chuyển RSSI (-100..-30 dBm) sang %
          strengthPercent = Math.max(0, Math.min(100, Math.round(((obj.rssi + 100) / 70) * 100)));
        } else if (typeof obj.strength === 'number' && Number.isFinite(obj.strength)) {
          strengthPercent =
            obj.strength <= 4
              ? Math.max(0, Math.min(100, Math.round((obj.strength / 4) * 100)))
              : Math.max(0, Math.min(100, Math.round(obj.strength)));
        }
      }
    }
  } catch {
    // Ignore native network probe error
  }

  if (connectionType === 'unknown' && typeof navigator !== 'undefined') {
    const navConn = (navigator as unknown as {
      connection?: { type?: string; effectiveType?: string; downlink?: number };
    }).connection;
    if (navConn?.type) {
      const t = navConn.type.toLowerCase();
      if (t.includes('wifi')) connectionType = 'wifi';
      else if (t.includes('cellular')) connectionType = 'cellular';
      else if (t.includes('ethernet')) connectionType = 'ethernet';
      else if (t.includes('none')) connectionType = 'none';
    }
  }

  const effectiveOnline = nativeOnline !== undefined ? nativeOnline : browserOnline;
  if (!effectiveOnline) {
    return {
      online: false,
      weakWifi: false,
      connectionType: 'none',
      strengthPercent,
      message: 'Thiết bị hiện đang mất kết nối mạng.',
    };
  }

  // Chỉ coi là Wi-Fi yếu khi đang dùng Wi-Fi VÀ có tín hiệu rõ ràng rất yếu (< 20%) hoặc ping probe thực tế bị timeout/lỗi nặng
  const weakBySignal =
    connectionType === 'wifi' && typeof strengthPercent === 'number' && strengthPercent < 20;

  let weakByProbe = false;
  if (!weakBySignal && typeof fetch === 'function') {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeout =
      controller && typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), 4500)
        : null;
    try {
      const start = Date.now();
      await fetch('https://clients3.google.com/generate_204', {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller?.signal,
      });
      const elapsed = Date.now() - start;
      // Chỉ đánh dấu yếu nếu phản hồi chạm ngưỡng > 4000ms
      if (elapsed > 4000) {
        weakByProbe = true;
      }
    } catch {
      // Nếu trình duyệt/WebView chặn generate_204 nhưng navigator.onLine vẫn true thì không ép báo Wi-Fi yếu sai
      weakByProbe = false;
    } finally {
      if (timeout !== null && typeof window !== 'undefined') {
        window.clearTimeout(timeout);
      }
    }
  }

  const isWeak = Boolean(weakBySignal || weakByProbe);
  return {
    online: true,
    weakWifi: isWeak,
    connectionType,
    strengthPercent,
    message: isWeak
      ? 'Kết nối mạng đang chậm, dữ liệu có thể đồng bộ chậm hơn bình thường.'
      : 'Kết nối mạng ổn định.',
  };
}

export async function getNativeBridgeStatus(): Promise<NativeBridgeStatus> {
  const net = await checkRealNetworkStatus();
  let gpsEnabled = false;
  let notificationListenerEnabled = false;
  let batteryOptimizationIgnored = false;

  try {
    const { called, result } = await callBridgeMethod([
      'getBridgeStatus',
      'getSystemStatus',
      'checkPermissionsStatus',
    ]);
    if (called && result && typeof result === 'object') {
      const obj = result as Record<string, unknown>;
      gpsEnabled = Boolean(obj.gpsEnabled ?? obj.locationEnabled ?? obj.gps ?? false);
      notificationListenerEnabled = Boolean(
        obj.notificationListenerEnabled ?? obj.notifEnabled ?? false
      );
      batteryOptimizationIgnored = Boolean(
        obj.batteryOptimizationIgnored ?? obj.ignoringBatteryOptimizations ?? false
      );
    }
  } catch {
    // Ignore status query error
  }

  return {
    isNative: isNativeAndroidApp(),
    hasViLuongBridge: getViLuongNativeBridge() !== null,
    networkOnline: net.online,
    networkType: net.connectionType,
    wifiStrengthPercent: net.strengthPercent,
    gpsEnabled,
    notificationListenerEnabled,
    batteryOptimizationIgnored,
    lastCheckedAt: new Date().toISOString(),
  };
}

// --- LỖI #6 & #7: GPS, bật/đồng bộ Quick Settings & mở Google Maps có điểm đi/đến ---
export async function getCurrentGpsLocation(options?: {
  forceHighAccuracy?: boolean;
  timeoutMs?: number;
}): Promise<GpsPositionResult> {
  const timeoutMs = options?.timeoutMs ?? 10000;

  try {
    const { called, result } = await callBridgeMethod(
      ['getCurrentLocation', 'getGpsLocation', 'requestLocation', 'getLastLocation'],
      { highAccuracy: options?.forceHighAccuracy !== false, timeoutMs }
    );
    if (called && result && typeof result === 'object') {
      const obj = result as Record<string, unknown>;
      const lat =
        typeof obj.lat === 'number'
          ? obj.lat
          : typeof obj.latitude === 'number'
            ? obj.latitude
            : undefined;
      const lng =
        typeof obj.lng === 'number'
          ? obj.lng
          : typeof obj.longitude === 'number'
            ? obj.longitude
            : undefined;
      if (typeof lat === 'number' && typeof lng === 'number') {
        return {
          ok: true,
          lat,
          lng,
          accuracy: typeof obj.accuracy === 'number' ? obj.accuracy : undefined,
          address: typeof obj.address === 'string' ? obj.address : undefined,
          provider: typeof obj.provider === 'string' ? obj.provider : 'android_gps',
          message: 'Đã bắt được tọa độ GPS hiện tại.',
        };
      }
    }
  } catch {
    // Fallback to browser geolocation
  }

  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    return new Promise<GpsPositionResult>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            ok: true,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            provider: 'browser_geolocation',
            message: 'Đã lấy vị trí GPS thành công.',
          });
        },
        (err) => {
          resolve({
            ok: false,
            message: err?.message || 'Không thể lấy vị trí GPS. Vui lòng kiểm tra quyền vị trí.',
          });
        },
        {
          enableHighAccuracy: options?.forceHighAccuracy !== false,
          timeout: timeoutMs,
          maximumAge: 15000,
        }
      );
    });
  }

  return {
    ok: false,
    message: 'Thiết bị không hỗ trợ lấy vị trí GPS.',
  };
}

export async function toggleOrSyncGpsAndQuickSettings(
  desiredEnabled?: boolean
): Promise<{ ok: boolean; enabled: boolean; message: string }> {
  try {
    const { called, result } = await callBridgeMethod(
      ['toggleGps', 'setGpsEnabled', 'syncQuickSettings', 'openLocationSettings'],
      {
        ...(typeof desiredEnabled === 'boolean' ? { enabled: desiredEnabled } : {}),
        syncTile: true,
      }
    );
    if (called) {
      let enabledState = desiredEnabled ?? true;
      let msg = 'Đã đồng bộ trạng thái GPS và Quick Settings.';
      if (result && typeof result === 'object') {
        const obj = result as Record<string, unknown>;
        if (typeof obj.enabled === 'boolean') enabledState = obj.enabled;
        else if (typeof obj.gpsEnabled === 'boolean') enabledState = obj.gpsEnabled;
        if (typeof obj.message === 'string' && obj.message.trim()) msg = obj.message.trim();
      }
      return { ok: true, enabled: enabledState, message: msg };
    }
  } catch {
    // Ignore native GPS toggle error
  }

  return {
    ok: false,
    enabled: Boolean(desiredEnabled),
    message: 'Chưa kết nối được bridge bật/đồng bộ GPS trên thiết bị.',
  };
}

export async function openGoogleMapsDirectionsExternal(params: {
  origin?: string;
  destination: string;
  travelMode?: 'driving' | 'walking' | 'bicycling' | 'transit';
}): Promise<boolean> {
  const destination = (params.destination || '').trim();
  const origin = (params.origin || '').trim();
  const travelMode = params.travelMode || 'driving';

  if (!destination) return false;

  try {
    const { called } = await callBridgeMethod(
      ['openGoogleMapsDirections', 'openMapsDirections', 'navigateGoogleMaps'],
      {
        origin,
        destination,
        travelMode,
      }
    );
    if (called) return true;
  } catch {
    // Fallback to URL intent
  }

  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  if (origin) {
    url.searchParams.set('origin', origin);
  }
  url.searchParams.set('destination', destination);
  url.searchParams.set('travelmode', travelMode);

  if (typeof window !== 'undefined') {
    try {
      const { called: openedExt } = await callBridgeMethod(['openExternalUrl'], {
        url: url.toString(),
      });
      if (!openedExt) {
        window.open(url.toString(), '_blank', 'noopener,noreferrer');
      }
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

// --- LỖI #8: Mở YouTube phát trực tiếp thay vì dừng ở trang tìm kiếm ---
export async function openYouTubeDirectPlayback(params: {
  videoId?: string;
  query?: string;
  title?: string;
}): Promise<boolean> {
  const videoId = (params.videoId || '').trim();
  const query = (params.query || params.title || '').trim();

  try {
    const { called } = await callBridgeMethod(
      ['openYouTubeVideo', 'playYouTube', 'openYouTubeDirect'],
      {
        videoId,
        query,
        title: params.title || query,
      }
    );
    if (called) return true;
  } catch {
    // Fallback to direct watch/deep link URL
  }

  const watchUrl = videoId
    ? `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&autoplay=1`
    : `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;

  if (typeof window !== 'undefined') {
    try {
      const { called: openedExt } = await callBridgeMethod(['openExternalUrl'], {
        url: watchUrl,
      });
      if (!openedExt) {
        window.open(watchUrl, '_blank', 'noopener,noreferrer');
      }
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

// --- LỖI #9: Lưu file PDF & JPG thật vào bộ nhớ thiết bị (Downloads / Pictures / MediaStore) ---
function base64ToBlob(base64OrDataUrl: string, mimeType: string): Blob {
  const pureBase64 = base64OrDataUrl.includes(',')
    ? base64OrDataUrl.split(',')[1]
    : base64OrDataUrl;
  const byteCharacters = atob(pureBase64);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  return new Blob([byteArray], { type: mimeType });
}

export async function saveBinaryFileToDeviceStorage(params: {
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'application/json';
  base64Data: string;
  subFolder?: 'Download' | 'Pictures';
}): Promise<SaveFileResult> {
  const cleanName = sanitizeFileName(params.fileName, 'viluong_export');
  const subFolder =
    params.subFolder || (params.mimeType.startsWith('image/') ? 'Pictures' : 'Download');

  try {
    const { called, result } = await callBridgeMethod(
      [
        'saveFileToPublicStorage',
        'saveFileToDownloads',
        'saveImageToGallery',
        'saveExportFile',
        'writePublicFile',
      ],
      {
        fileName: cleanName,
        mimeType: params.mimeType,
        base64Data: params.base64Data,
        folder: subFolder,
      }
    );

    if (called && result && typeof result === 'object') {
      const obj = result as Record<string, unknown>;
      const success = obj.ok !== false && obj.success !== false;
      if (success) {
        const resolvedPath =
          (typeof obj.path === 'string' && obj.path.trim()) ||
          (typeof obj.filePath === 'string' && obj.filePath.trim()) ||
          `/storage/emulated/0/${subFolder}/${cleanName}`;
        const resolvedUri =
          (typeof obj.uri === 'string' && obj.uri.trim()) ||
          (typeof obj.fileUri === 'string' && obj.fileUri.trim()) ||
          undefined;

        return {
          ok: true,
          fileName: cleanName,
          path: resolvedPath,
          uri: resolvedUri,
          savedToDeviceStorage: true,
          message: `Đã lưu thật file ${cleanName} vào ${resolvedPath}.`,
        };
      }
    }
  } catch {
    // Fallback to browser/Capacitor download blob if native method unavailable
  }

  // Fallback trình duyệt / WebView download thật bằng Blob URL
  try {
    if (typeof document !== 'undefined') {
      const blob = base64ToBlob(params.base64Data, params.mimeType);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = cleanName;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);

      return {
        ok: true,
        fileName: cleanName,
        path: `${subFolder}/${cleanName}`,
        savedToDeviceStorage: true,
        message: `Đã xuất và lưu file ${cleanName}.`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      fileName: cleanName,
      path: `${subFolder}/${cleanName}`,
      savedToDeviceStorage: false,
      message:
        err instanceof Error && err.message
          ? `Không thể lưu file ${cleanName}: ${err.message}`
          : `Không thể lưu file ${cleanName} vào bộ nhớ thiết bị.`,
    };
  }

  return {
    ok: false,
    fileName: cleanName,
    path: `${subFolder}/${cleanName}`,
    savedToDeviceStorage: false,
    message: `Không thể lưu file ${cleanName}.`,
  };
}

// --- LỖI #11: Quét app cài đặt & app hệ thống kèm icon thật của từng app ---
export async function scanInstalledAppsWithIcons(): Promise<InstalledAppScanResult> {
  try {
    const { called, result } = await callBridgeMethod([
      'getInstalledApps',
      'scanInstalledApps',
      'listInstalledPackages',
    ]);

    if (called && result) {
      const rawList = Array.isArray(result)
        ? result
        : typeof result === 'object' && Array.isArray((result as { apps?: unknown[] }).apps)
          ? (result as { apps: unknown[] }).apps
          : [];

      if (rawList.length > 0) {
        const mapped: MonitoredApp[] = rawList
          .map((item, index) => {
            const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
            const pkg =
              (typeof obj.packageName === 'string' && obj.packageName.trim()) ||
              (typeof obj.pkg === 'string' && obj.pkg.trim()) ||
              `com.app.item${index}`;
            const name =
              (typeof obj.name === 'string' && obj.name.trim()) ||
              (typeof obj.appName === 'string' && obj.appName.trim()) ||
              (typeof obj.label === 'string' && obj.label.trim()) ||
              pkg;
            const iconBase64 =
              (typeof obj.iconBase64 === 'string' && obj.iconBase64.trim()) ||
              (typeof obj.icon === 'string' && obj.icon.trim()) ||
              undefined;
            const normalizedIcon = iconBase64
              ? iconBase64.startsWith('data:image')
                ? iconBase64
                : `data:image/png;base64,${iconBase64}`
              : undefined;

            const isSystem = Boolean(obj.isSystem ?? obj.systemApp ?? false);
            const lower = `${pkg} ${name}`.toLowerCase();
            let category: MonitoredApp['category'] = 'social';
            if (
              lower.includes('bank') ||
              lower.includes('pay') ||
              lower.includes('momo') ||
              lower.includes('vcb') ||
              lower.includes('acb') ||
              lower.includes('vietin') ||
              lower.includes('techcom') ||
              lower.includes('sacom')
            ) {
              category = 'bank';
            } else if (isSystem) {
              category = 'system';
            } else if (lower.includes('mail') || lower.includes('drive') || lower.includes('office')) {
              category = 'business';
            }

            return {
              packageName: pkg,
              name,
              category,
              isSystem,
              installed: true,
              selected: Boolean(obj.selected ?? false),
              ...(normalizedIcon ? { iconUrl: normalizedIcon } : {}),
            } as MonitoredApp;
          });

        return {
          apps: mapped,
          totalCount: mapped.length,
          fromNative: true,
        };
      }
    }
  } catch {
    // Fallback to common apps list
  
