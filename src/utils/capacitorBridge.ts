import { MonitoredApp } from '../types/app';

export interface ViLuongBridgePlugin {
  requestNotificationAccess(): Promise<{ granted: boolean }>;
  isNotificationAccessEnabled(): Promise<{ enabled: boolean }>;
  requestOverlayPermission(): Promise<{ granted: boolean }>;
  isOverlayPermissionGranted(): Promise<{ granted: boolean }>;
  isBatteryOptimizationIgnored(): Promise<{ ignored: boolean }>;
  isMicrophoneGranted(): Promise<{ granted: boolean }>;
  requestMicrophonePermission(): Promise<{ granted: boolean }>;
  isDeviceLocked(): Promise<{ locked: boolean }>;
  requestBiometricUnlockForOrders(): Promise<{ unlocked: boolean }>;
  setLockScreenAssistantConfig(options: {
    enabled: boolean;
    sensitivityBoost: number;
    minNoiseDb: number;
  }): Promise<{ ok: boolean }>;
  showLockScreenOverlay(options: { visible: boolean }): Promise<{ shown: boolean }>;
  requestAddQuickSettingsTile(): Promise<{ requested: boolean; message?: string }>;
  getInstalledApps(): Promise<{ apps: MonitoredApp[] }>;
  requestIgnoreBatteryOptimization(): Promise<{ requested: boolean }>;
  openAppByPackage(options: { packageName: string }): Promise<{ opened: boolean }>;
  openZaloChat(options: { phone: string }): Promise<{ opened: boolean }>;
  findAndCallContact(options: {
    query: string;
    fallbackPhone?: string;
  }): Promise<{ called: boolean; name?: string; phone?: string }>;
  sendSms(options: { phone: string; message: string }): Promise<{ sent: boolean }>;
  startWakeWordService(): Promise<{ active: boolean }>;
  stopWakeWordService(): Promise<{ active: boolean }>;
  scanBluetoothPrinters(): Promise<{ devices: Array<{ name: string; address: string }> }>;
  printEscPos(options: { address: string; text: string }): Promise<{ printed: boolean }>;
  showFloatingBubble(options: { label: string }): Promise<{ shown: boolean }>;
  setMonitoredPackages?(options: { packages: string[] }): Promise<{ ok: boolean; count: number }>;
  getPermissionStatuses?(): Promise<{
    notifications: boolean;
    notificationListener: boolean;
    postNotifications: boolean;
    microphone: boolean;
    background247: boolean;
    batteryUnrestricted: boolean;
    lockScreen: boolean;
    overlay: boolean;
    gps: boolean;
    installedApps: boolean;
    contactsAndSms: boolean;
  }>;
  requestPostNotificationsPermission?(): Promise<{ granted: boolean }>;
  requestLocationPermission?(): Promise<{ granted: boolean }>;
  requestContactsAndSmsPermissions?(): Promise<{ granted: boolean }>;
  getCurrentGpsLocation?(): Promise<{
    ok: boolean;
    lat?: number;
    lon?: number;
    accuracy?: number;
    permissionDenied?: boolean;
    message?: string;
  }>;
  openGoogleMapsDirections?(options: {
    destLat?: number;
    destLon?: number;
    destQuery?: string;
    originLat?: number;
    originLon?: number;
    travelMode?: 'driving' | 'bike' | 'foot';
  }): Promise<{ opened: boolean }>;
  openExternalUrl?(options: { url: string }): Promise<{ opened: boolean }>;
  startNativeSpeechRecognition?(): Promise<{
    started: boolean;
    unavailable?: boolean;
    permissionDenied?: boolean;
  }>;
  stopNativeSpeechRecognition?(): Promise<{ stopped: boolean }>;
  saveSecureApiKeys?(options: { payload: string }): Promise<{ saved: boolean; encrypted?: boolean }>;
  loadSecureApiKeys?(): Promise<{ payload: string; encrypted?: boolean }>;
  clearSecureApiKeys?(): Promise<{ cleared: boolean }>;
  addListener?: (
    eventName: string,
    cb: (data: Record<string, unknown>) => void
  ) => Promise<{ remove: () => Promise<void> }>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    ViLuongBridge?: ViLuongBridgePlugin;
  };
}

function getCapacitor(): CapacitorGlobal | undefined {
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

export function isNativeAndroid(): boolean {
  const cap = getCapacitor();
  return Boolean(cap?.isNativePlatform?.());
}

export function getBridge(): ViLuongBridgePlugin | null {
  return getCapacitor()?.Plugins?.ViLuongBridge ?? null;
}

export async function nativeOpenZalo(phone: string): Promise<void> {
  const bridge = getBridge();
  const clean = phone.replace(/[^\d]/g, '');
  if (bridge) {
    await bridge.openZaloChat({ phone: clean });
    return;
  }
  const link = document.createElement('a');
  link.href = `https://zalo.me/${clean}`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.click();
}

export async function nativeCallPhone(query: string, phone?: string): Promise<{ ok: boolean; note: string }> {
  const bridge = getBridge();
  if (bridge) {
    const res = await bridge.findAndCallContact({ query, fallbackPhone: phone });
    return {
      ok: res.called,
      note: res.called ? `Đang gọi ${res.name || query}` : 'Không tìm thấy số điện thoại',
    };
  }
  if (phone) {
    const clean = phone.replace(/[^\d+]/g, '');
    const link = document.createElement('a');
    link.href = `tel:${clean}`;
    link.click();
    return { ok: true, note: `Đang mở trình quay số tới ${clean}` };
  }
  return { ok: false, note: `Chưa có số của "${query}" trong danh bạ app.` };
}

export async function nativeOpenApp(appName: string): Promise<{ ok: boolean; note: string }> {
  const packageMap: Record<string, { pkg: string; webUrl: string }> = {
    zalo: { pkg: 'com.zing.zalo', webUrl: 'https://chat.zalo.me' },
    youtube: { pkg: 'com.google.android.youtube', webUrl: 'https://www.youtube.com' },
    facebook: { pkg: 'com.facebook.katana', webUrl: 'https://www.facebook.com' },
    tiktok: { pkg: 'com.ss.android.ugc.trill', webUrl: 'https://www.tiktok.com' },
    maps: { pkg: 'com.google.android.apps.maps', webUrl: 'https://maps.google.com' },
    'google maps': { pkg: 'com.google.android.apps.maps', webUrl: 'https://maps.google.com' },
    zing: { pkg: 'com.zing.mp3', webUrl: 'https://zingmp3.vn' },
    'zing mp3': { pkg: 'com.zing.mp3', webUrl: 'https://zingmp3.vn' },
    vietcombank: { pkg: 'com.VCB', webUrl: 'https://vcbdigibank.vietcombank.com.vn' },
    momo: { pkg: 'com.mservice.momotransfer', webUrl: 'https://momo.vn' },
  };
  const key = appName.trim().toLowerCase();
  const target = packageMap[key];
  const bridge = getBridge();
  if (bridge && target) {
    const res = await bridge.openAppByPackage({ packageName: target.pkg });
    return { ok: res.opened, note: `Đã mở ứng dụng ${appName}` };
  }
  if (target) {
    const a = document.createElement('a');
    a.href = target.webUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
    return { ok: true, note: `Đã mở ${appName}` };
  }
  return { ok: false, note: `Chưa nhận diện ứng dụng "${appName}" trên trình duyệt.` };
}

export async function nativeGetCurrentGps(): Promise<{
  ok: boolean;
  lat?: number;
  lon?: number;
  accuracy?: number;
  permissionDenied?: boolean;
  message?: string;
} | null> {
  const bridge = getBridge();
  if (!bridge?.getCurrentGpsLocation) return null;
  try {
    return await bridge.getCurrentGpsLocation();
  } catch {
    return null;
  }
}

export function buildGoogleMapsDirectionsUrl(options: {
  destLat?: number;
  destLon?: number;
  destQuery?: string;
  originLat?: number;
  originLon?: number;
  travelMode?: 'driving' | 'bike' | 'foot';
}): string {
  const destParam =
    typeof options.destLat === 'number' && typeof options.destLon === 'number'
      ? `${options.destLat},${options.destLon}`
      : options.destQuery || '';
  const modeMap: Record<string, string> = {
    driving: 'driving',
    bike: 'bicycling',
    foot: 'walking',
  };
  const params = new URLSearchParams({
    api: '1',
    destination: destParam,
    travelmode: modeMap[options.travelMode || 'driving'] || 'driving',
  });
  if (typeof options.originLat === 'number' && typeof options.originLon === 'number') {
    params.set('origin', `${options.originLat},${options.originLon}`);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export async function nativeOpenGoogleMapsDirections(options: {
  destLat?: number;
  destLon?: number;
  destQuery?: string;
  originLat?: number;
  originLon?: number;
  travelMode?: 'driving' | 'bike' | 'foot';
}): Promise<void> {
  const bridge = getBridge();
  if (bridge?.openGoogleMapsDirections) {
    try {
      const res = await bridge.openGoogleMapsDirections(options);
      if (res?.opened) return;
    } catch {
      // Fall back to external URL below
    }
  }

  const webUrl = buildGoogleMapsDirectionsUrl(options);
  const link = document.createElement('a');
  link.href = webUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function nativeOpenExternalUrl(rawUrl: string): Promise<boolean> {
  let safeUrl: URL;
  try {
    safeUrl = new URL(rawUrl);
  } catch {
    return false;
  }
  if (safeUrl.protocol !== 'https:') {
    return false;
  }

  const bridge = getBridge();
  if (bridge?.openExternalUrl) {
    try {
      const res = await bridge.openExternalUrl({ url: safeUrl.toString() });
      if (res?.opened) return true;
    } catch {
      // Fall back to standard external anchor click
    }
  }

  const link = document.createElement('a');
  link.href = safeUrl.toString();
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
}

export interface UnifiedSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (e: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void;
  onerror: (e?: { error?: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
}

export function getBrowserSpeechRecCtor(): (new () => UnifiedSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => UnifiedSpeechRecognition;
    webkitSpeechRecognition?: new () => UnifiedSpeechRecognition;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function createUnifiedSpeechRecCtor(): (new () => UnifiedSpeechRecognition) | null {
  const browserCtor = getBrowserSpeechRecCtor();
  if (browserCtor) return browserCtor;

  const bridge = getBridge();
  if (!bridge?.startNativeSpeechRecognition) return null;

  return class NativeAndroidSpeechAdapter implements UnifiedSpeechRecognition {
    lang = 'vi-VN';
    continuous = false;
    interimResults = true;
    onresult: UnifiedSpeechRecognition['onresult'] = () => {};
    onerror: UnifiedSpeechRecognition['onerror'] = () => {};
    onend: UnifiedSpeechRecognition['onend'] = () => {};

    private stopped = false;
    private handles: Array<{ remove: () => Promise<void> }> = [];

    private cleanupListeners() {
      const toRemove = this.handles.splice(0, this.handles.length);
      toRemove.forEach((h) => {
        h.remove().catch(() => {});
      });
    }

    start() {
      this.stopped = false;
      this.cleanupListeners();

      const setupAndRun = async () => {
        if (!bridge.addListener || !bridge.startNativeSpeechRecognition) {
          this.onerror({ error: 'service-not-allowed' });
          return;
        }
        try {
          const hResult = await bridge.addListener('nativeSpeechResult', (data) => {
            if (this.stopped) return;
            const text = String(data?.text || '');
            const isFinal = Boolean(data?.isFinal);
            if (!text) return;
            this.onresult({
              resultIndex: 0,
              results: {
                0: { isFinal, 0: { transcript: text } },
                length: 1,
              },
            });
          });
          const hErr = await bridge.addListener('nativeSpeechError', (err) => {
            if (this.stopped) return;
            this.cleanupListeners();
            const code = Number(err?.code ?? 0);
            if (code === 9) {
              this.onerror({ error: 'not-allowed' });
            } else if (code === 7 || code === 6) {
              this.onend();
            } else {
              this.onerror({ error: `native-${code}` });
            }
          });
          const hEnd = await bridge.addListener('nativeSpeechEnd', () => {
            if (this.stopped) return;
            this.cleanupListeners();
            this.onend();
          });
          this.handles.push(hResult, hErr, hEnd);

          const res = await bridge.startNativeSpeechRecognition();
          if (!res?.started) {
            this.cleanupListeners();
            this.onerror({ error: res?.permissionDenied ? 'not-allowed' : 'unavailable' });
          }
        } catch {
          this.cleanupListeners();
          this.onerror({ error: 'unavailable' });
        }
      };

      void setupAndRun();
    }

    stop() {
      this.stopped = true;
      this.cleanupListeners();
      bridge.stopNativeSpeechRecognition?.().catch(() => {});
    }
  };
}

