import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AppSettings,
  Customer,
  GoogleUserProfile,
  InventoryItem,
  NotificationItem,
  Order,
  TabId,
  VoiceOrderDraft,
  WeatherInfo,
} from './types/app';
import {
  DEFAULT_APP_SETTINGS,
  INITIAL_CUSTOMERS,
  INITIAL_INVENTORY,
  INITIAL_NOTIFICATIONS,
  INITIAL_ORDERS,
} from './data/defaults';
import {
  computeOrderRemaining,
  computeOrderStatus,
  formatVND,
  normalizeVietnamesePhone,
} from './utils/format';
import {
  clearSpeechQueue,
  getSavedVoicePersona,
  previewVoicePersona,
  readWeatherAloudNow,
  speakRepeatedly,
  speakText,
  stopSpeaking,
} from './utils/tts';
import {
  addApiKeySlot,
  ApiKeyManagerConfig,
  loadApiKeyConfig,
  openFreeApiKeyPage,
  pasteApiKeyFromClipboard,
  removeApiKeySlot,
  resetAllSlotStatuses,
  saveApiKeyConfig,
  updateApiKeySlot,
} from './utils/apiKeyManager';
import {
  getSavedGoogleProfile,
  saveGoogleProfile,
  signInWithGoogleAccount,
  signOutGoogleAccount,
} from './utils/googleAuth';
import {
  checkRealNetworkStatus,
  getCurrentGpsLocation,
  getLocalBackupFiles,
  getNativeBridgeStatus,
  NativeBridgeStatus,
  openGoogleMapsDirectionsExternal,
  openYouTubeDirectPlayback,
  saveLocalBackupSnapshot,
  scanInstalledAppsWithIcons,
  toggleOrSyncGpsAndQuickSettings,
} from './utils/capacitorBridge';
import { parseBankOrZaloTransferAlert } from './utils/voiceBusinessParser';
import { buildWeatherSpeechScript, runAssistantQuery } from './utils/assistantEngine';
import TabOrders from './components/TabOrders';
import TabAssistant from './components/TabAssistant';
import TabCustomers from './components/TabCustomers';
import TabNotifications from './components/TabNotifications';
import TabSettings from './components/TabSettings';
import OsmMapModal from './components/OsmMapModal';
import InvoiceModal from './components/InvoiceModal';
import Icon3D from './components/Icon3D';

const STORAGE_KEYS = {
  ORDERS: 'vl_business_orders_v1',
  CUSTOMERS: 'vl_business_customers_v1',
  INVENTORY: 'vl_business_inventory_v1',
  NOTIFICATIONS: 'vl_business_notifications_v1',
  SETTINGS: 'vl_business_settings_v1',
  ACTIVE_TAB: 'vl_business_active_tab_v1',
};

interface NotificationQueueEntry {
  id: string;
  notificationId: string;
  text: string;
  repeatCount: number;
  isTestRepeat?: boolean;
}

function readStorageJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed !== null && parsed !== undefined ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorageJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage error
  }
}

function createDefaultWeather(lat?: number, lng?: number): WeatherInfo {
  return {
    location: 'Bình Trị Đông, TP. Hồ Chí Minh',
    temperatureC: 31,
    condition: 'Nắng nhẹ, gió thoáng',
    humidity: 72,
    windKmh: 11,
    advice: 'Thời tiết thuận lợi đi giao máy và làm việc tại xưởng, nhớ mang nón và nước uống.',
    updatedAt: new Date().toISOString(),
    lat: lat ?? 10.7685,
    lng: lng ?? 106.6062,
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const saved = readStorageJson<string>(STORAGE_KEYS.ACTIVE_TAB, 'orders');
    if (
      saved === 'orders' ||
      saved === 'assistant' ||
      saved === 'customers' ||
      saved === 'notifications' ||
      saved === 'settings'
    ) {
      return saved;
    }
    return 'orders';
  });

  const [orders, setOrders] = useState<Order[]>(() =>
    readStorageJson<Order[]>(STORAGE_KEYS.ORDERS, INITIAL_ORDERS)
  );
  const [customers, setCustomers] = useState<Customer[]>(() =>
    readStorageJson<Customer[]>(STORAGE_KEYS.CUSTOMERS, INITIAL_CUSTOMERS)
  );
  const [inventory, setInventory] = useState<InventoryItem[]>(() =>
    readStorageJson<InventoryItem[]>(STORAGE_KEYS.INVENTORY, INITIAL_INVENTORY)
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    readStorageJson<NotificationItem[]>(STORAGE_KEYS.NOTIFICATIONS, INITIAL_NOTIFICATIONS)
  );
  const [settings, setSettings] = useState<AppSettings>(() => {
    const loaded = readStorageJson<Partial<AppSettings>>(STORAGE_KEYS.SETTINGS, {});
    return {
      ...DEFAULT_APP_SETTINGS,
      ...loaded,
      voicePersona: loaded.voicePersona || getSavedVoicePersona(),
      monitoredApps:
        Array.isArray(loaded.monitoredApps) && loaded.monitoredApps.length > 0
          ? loaded.monitoredApps
          : DEFAULT_APP_SETTINGS.monitoredApps,
    };
  });

  const [apiKeyConfig, setApiKeyConfig] = useState<ApiKeyManagerConfig>(() => loadApiKeyConfig());
  const [googleUser, setGoogleUser] = useState<GoogleUserProfile | null>(() =>
    getSavedGoogleProfile()
  );
  const [weather, setWeather] = useState<WeatherInfo>(() => createDefaultWeather());
  const [bridgeStatus, setBridgeStatus] = useState<NativeBridgeStatus>({
    isNative: Capacitor.isNativePlatform(),
    hasViLuongBridge: false,
    networkOnline: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
    networkType: 'unknown',
    gpsEnabled: false,
    notificationListenerEnabled: false,
    batteryOptimizationIgnored: false,
    lastCheckedAt: new Date().toISOString(),
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [isSpeakingWeather, setIsSpeakingWeather] = useState<boolean>(false);
  const [queueCount, setQueueCount] = useState<number>(0);

  // Modals & drafts
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [mapModalState, setMapModalState] = useState<{
    open: boolean;
    title: string;
    address: string;
    lat?: number;
    lng?: number;
    destinationAddress?: string;
    order?: Order;
  }>({
    open: false,
    title: 'Bản đồ định vị & giao hàng',
    address: '48/4/20 Đường số 6, Bình Trị Đông, TP. Hồ Chí Minh',
  });
  const [voiceOrderDraft, setVoiceOrderDraft] = useState<VoiceOrderDraft | null>(null);
  const [localBackups, setLocalBackups] = useState(() => getLocalBackupFiles());

  const notifQueueRef = useRef<NotificationQueueEntry[]>([]);
  const isDrainingNotifQueueRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(toastTimerRef.current);
    }
    if (typeof window !== 'undefined') {
      toastTimerRef.current = window.setTimeout(() => {
        setToastMessage(null);
      }, 3400);
    }
  }, []);

  // Persist core states
  useEffect(() => {
    writeStorageJson(STORAGE_KEYS.ORDERS, orders);
  }, [orders]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEYS.CUSTOMERS, customers);
  }, [customers]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEYS.INVENTORY, inventory);
  }, [inventory]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEYS.NOTIFICATIONS, notifications);
  }, [notifications]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEYS.SETTINGS, settings);
  }, [settings]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEYS.ACTIVE_TAB, activeTab);
  }, [activeTab]);

  // Refresh bridge & real network status without false "weak wifi" alerts
  const refreshSystemAndNetwork = useCallback(async () => {
    try {
      const [status, net] = await Promise.all([
        getNativeBridgeStatus(),
        checkRealNetworkStatus(),
      ]);
      setBridgeStatus({
        ...status,
        networkOnline: net.online,
        networkType: net.connectionType,
        wifiStrengthPercent: net.strengthPercent,
      });
    } catch {
      // Ignore probe error
    }
  }, []);

  useEffect(() => {
    void refreshSystemAndNetwork();

    const handleOnline = () => {
      void refreshSystemAndNetwork();
    };
    const handleOffline = () => {
      setBridgeStatus((prev) => ({
        ...prev,
        networkOnline: false,
        networkType: 'none',
        lastCheckedAt: new Date().toISOString(),
      }));
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
    }

    const intervalId =
      typeof window !== 'undefined'
        ? window.setInterval(() => {
            void refreshSystemAndNetwork();
          }, 30000)
        : null;

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
      if (intervalId !== null && typeof window !== 'undefined') {
        window.clearInterval(intervalId);
      }
    };
  }, [refreshSystemAndNetwork]);

  // Weather fetcher (Lỗi #4 & #13)
  const fetchCurrentWeather = useCallback(
    async (speakAfterFetch: boolean = false) => {
      let lat = weather.lat ?? 10.7685;
      let lng = weather.lng ?? 106.6062;
      let locationName = weather.location || 'Bình Trị Đông, TP. Hồ Chí Minh';

      try {
        const gps = await getCurrentGpsLocation({ timeoutMs: 5000 });
        if (gps.ok && typeof gps.lat === 'number' && typeof gps.lng === 'number') {
          lat = gps.lat;
          lng = gps.lng;
          if (gps.address && gps.address.trim()) {
            locationName = gps.address.trim();
          }
        }
      } catch {
        // Use default coordinates
      }

      let nextWeather: WeatherInfo = createDefaultWeather(lat, lng);
      nextWeather.location = locationName;

      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
          String(lat)
        )}&longitude=${encodeURIComponent(String(lng))}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&timezone=Asia%2FBangkok`;
        const resp = await fetch(url);
        if (resp.ok) {
          const data = (await resp.json()) as {
            current?: {
              temperature_2m?: number;
              relative_humidity_2m?: number;
              weather_code?: number;
              wind_speed_10m?: number;
            };
          };
          const cur = data.current;
          if (cur) {
            const code = cur.weather_code ?? 1;
            let condition = 'Trời quang, thoáng đãng';
            let advice = 'Thời tiết ổn định cho công việc giao nhận và kiểm tra máy móc.';
            if (code >= 51 && code <= 67) {
              condition = 'Có mưa nhẹ đến vừa';
              advice = 'Đang có mưa, nhớ bọc kỹ máy móc và mặc áo mưa khi đi giao hàng.';
            } else if (code >= 80 && code <= 99) {
              condition = 'Mưa rào / dông';
              advice = 'Có mưa dông, hạn chế di chuyển đường xa và chú ý an toàn điện.';
            } else if (code >= 2 && code <= 48) {
              condition = 'Nhiều mây, mát mẻ';
              advice = 'Trời nhiều mây, dịu mát, thuận lợi làm việc.';
            }

            nextWeather = {
              location: locationName,
              temperatureC:
                typeof cur.temperature_2m === 'number'
                  ? Math.round(cur.temperature_2m)
                  : 31,
              condition,
              humidity:
                typeof cur.relative_humidity_2m === 'number'
                  ? Math.round(cur.relative_humidity_2m)
                  : 72,
              windKmh:
                typeof cur.wind_speed_10m === 'number'
                  ? Math.round(cur.wind_speed_10m)
                  : 10,
              advice,
              updatedAt: new Date().toISOString(),
              lat,
              lng,
            };
          }
        }
      } catch {
        // Keep fallback weather info
      }

      setWeather(nextWeather);

      if (speakAfterFetch) {
        setIsSpeakingWeather(true);
        try {
          await readWeatherAloudNow(nextWeather, settings);
        } finally {
          setIsSpeakingWeather(false);
        }
      }

      return nextWeather;
    },
    [settings, weather.lat, weather.lng, weather.location]
  );

  // Notification queue processor (Lỗi #1: đọc hàng đợi lặp đúng số lần, hỗ trợ test 10 lần & log)
  const drainNotificationQueue = useCallback(async () => {
    if (isDrainingNotifQueueRef.current) return;
    isDrainingNotifQueueRef.current = true;

    try {
      while (notifQueueRef.current.length > 0) {
        setQueueCount(notifQueueRef.current.length);
        const currentEntry = notifQueueRef.current.shift();
        if (!currentEntry) break;

        setSpeakingId(currentEntry.notificationId);
        const repeats = Math.max(1, Math.min(20, currentEntry.repeatCount || 1));

        await speakRepeatedly(
          currentEntry.text,
          repeats,
          {
            persona: settings.voicePersona,
            volume: settings.voiceVolume,
            rate: settings.voiceRate,
            pitch: settings.voicePitch,
            onError: () => {
              // Keep draining queue even if one utterance fails
            },
          },
          400
        );

        setNotifications((prev) =>
          prev.map((n) =>
            n.id === currentEntry.notificationId
              ? {
                  ...n,
                  read: true,
                  spokenCount: (n.spokenCount || 0) + repeats,
                  lastSpokenAt: new Date().toISOString(),
                }
              : n
          )
        );
      }
    } finally {
      isDrainingNotifQueueRef.current = false;
      setSpeakingId(null);
      setQueueCount(0);
    }
  }, [settings.voicePersona, settings.voicePitch, settings.voiceRate, settings.voiceVolume]);

  const enqueueNotificationSpeech = useCallback(
    (item: NotificationItem, repeatTimes?: number, isTestRepeat: boolean = false) => {
      const configuredRepeat =
        typeof repeatTimes === 'number'
          ? repeatTimes
          : settings.repeatNotifications
            ? Math.max(2, settings.repeatCount || 2)
            : 1;

      const spokenBody = `${item.appName || item.sender || 'Thông báo'}: ${item.title ? item.title + '. ' : ''}${item.body || ''}`.trim();

      notifQueueRef.current.push({
        id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        notificationId: item.id,
        text: spokenBody,
        repeatCount: configuredRepeat,
        isTestRepeat,
      });

      setQueueCount(notifQueueRef.current.length);
      void drainNotificationQueue();
    },
    [drainNotificationQueue, settings.repeatCount, settings.repeatNotifications]
  );

  // Listen to native Android notification events if dispatched on window
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleNativeNotif = (ev: Event) => {
      const customEv = ev as CustomEvent<Record<string, unknown>>;
      const detail = customEv.detail || {};
      const pkg = String(detail.packageName || detail.pkg || 'com.zing.zalo');
      const appName = String(detail.appName || 'Thông báo');
      const sender = String(detail.sender || detail.title || appName);
      const title = String(detail.title || sender);
      const body = String(detail.body || detail.text || detail.message || '');

      if (!body.trim()) return;

      const isMonitored =
        !Array.isArray(settings.monitoredApps) ||
        settings.monitoredApps.length === 0 ||
        settings.monitoredApps.some(
          (a) => a.selected && a.packageName.toLowerCase() === pkg.toLowerCase()
        );

      const newNotif: NotificationItem = {
        id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        packageName: pkg,
        appName,
        sender,
        title,
        body,
        timestamp: new Date().toISOString(),
        read: false,
        spokenCount: 0,
      };

      setNotifications((prev) => [newNotif, ...prev].slice(0, 200));

      const parsedTransfer = parseBankOrZaloTransferAlert({
        id: newNotif.id,
        packageName: pkg,
        appName,
        sender,
        message: body,
      });

      if (parsedTransfer && parsedTransfer.amount > 0) {
        showToast(
          `Phát hiện biến động ${formatVND(parsedTransfer.amount)} từ ${parsedTransfer.customerName}`
        );
      }

      if (settings.readNotificationsAloud && isMonitored) {
        enqueueNotificationSpeech(newNotif);
      }
    };

    window.addEventListener('viluong:notification', handleNativeNotif as EventListener);
    return () => {
      window.removeEventListener('viluong:notification', handleNativeNotif as EventListener);
    };
  }, [enqueueNotificationSpeech, settings.monitoredApps, settings.readNotificationsAloud, showToast]);

  // Orders handlers
  const handleAddOrder = useCallback(
    (orderInput: Omit<Order, 'id' | 'remainingAmount' | 'status' | 'createdAt'>) => {
      const totalPrice = Math.max(0, Math.round(orderInput.totalPrice || 0));
      const depositAmount = Math.max(0, Math.round(orderInput.depositAmount || 0));
      const shippingFee = Math.max(0, Math.round(orderInput.shippingFee || 0));
      const remainingAmount = computeOrderRemaining(totalPrice, depositAmount, shippingFee);
      const status = computeOrderStatus(totalPrice, depositAmount, shippingFee);

      const created: Order = {
        ...orderInput,
        id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        phone: normalizeVietnamesePhone(orderInput.phone || ''),
        totalPrice,
        depositAmount,
        shippingFee,
        remainingAmount,
        status,
        createdAt: orderInput.createdAt || new Date().toISOString(),
      };

      setOrders((prev) => [created, ...prev]);

      // Sync customer if phone/name present
      if (created.customerName.trim()) {
        setCustomers((prev) => {
          const normPhone = normalizeVietnamesePhone(created.phone);
          const existingIdx = prev.findIndex(
            (c) =>
              (normPhone && normalizeVietnamesePhone(c.phone) === normPhone) ||
              c.name.trim().toLowerCase() === created.customerName.trim().toLowerCase()
          );
          if (existingIdx >= 0) {
            const copy = [...prev];
            copy[existingIdx] = {
              ...copy[existingIdx],
              phone: created.phone || copy[existingIdx].phone,
              address: created.address || copy[existingIdx].address,
              totalOrders: (copy[existingIdx].totalOrders || 0) + 1,
              totalSpent: (copy[existingIdx].totalSpent || 0) + created.totalPrice,
              totalDebt: (copy[existingIdx].totalDebt || 0) + created.remainingAmount,
              lastOrderDate: created.deliveryDate || new Date().toISOString().slice(0, 10),
            };
            return copy;
          }
          const newCust: Customer = {
            id: `cust_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            name: created.customerName.trim(),
            phone: created.phone || '',
            address: created.address || '',
            totalOrders: 1,
            totalSpent: created.totalPrice,
            totalDebt: created.remainingAmount,
            lastOrderDate: created.deliveryDate || new Date().toISOString().slice(0, 10),
            notes: created.notes,
          };
          return [newCust, ...prev];
        });
      }

      showToast(`Đã lưu đơn hàng ${created.orderCode} cho ${created.customerName}.`);
      return created;
    },
    [showToast]
  );

  const handleUpdateOrder = useCallback(
    (orderId: string, patch: Partial<Order>) => {
      setOrders((prev) =>
        prev.map((o) => {
          if (o.id !== orderId) return o;
          const totalPrice = Math.max(0, Math.round(patch.totalPrice ?? o.totalPrice ?? 0));
          const depositAmount = Math.max(
            0,
            Math.round(patch.depositAmount ?? o.depositAmount ?? 0)
          );
          const shippingFee = Math.max(0, Math.round(patch.shippingFee ?? o.shippingFee ?? 0));
          const remainingAmount = computeOrderRemaining(totalPrice, depositAmount, shippingFee);
          const status = patch.status ?? computeOrderStatus(totalPrice, depositAmount, shippingFee);

          return {
            ...o,
            ...patch,
            phone:
              patch.phone !== undefined ? normalizeVietnamesePhone(patch.phone) : o.phone,
            totalPrice,
            depositAmount,
            shippingFee,
            remainingAmount,
            status,
          };
        })
      );
      showToast('Đã cập nhật đơn hàng.');
    },
    [showToast]
  );

  const handleDeleteOrder = useCallback(
    (orderId: string) => {
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      showToast('Đã xóa đơn hàng.');
    },
    [showToast]
  );

  const handleAddCustomer = useCallback(
    (custInput: Omit<Customer, 'id' | 'totalOrders' | 'totalSpent' | 'totalDebt'>) => {
      const created: Customer = {
        ...custInput,
        id: `cust_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        phone: normalizeVietnamesePhone(custInput.phone || ''),
        totalOrders: 0,
        totalSpent: 0,
        totalDebt: 0,
      };
      setCustomers((prev) => [created, ...prev]);
      showToast(`Đã thêm khách hàng ${created.name}.`);
      return created;
    },
    [showToast]
  );

  const handleUpdateCustomer = useCallback(
    (customerId: string, patch: Partial<Customer>) => {
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === customerId
            ? {
                ...c,
                ...patch,
                phone:
                  patch.phone !== undefined ? normalizeVietnamesePhone(patch.phone) : c.phone,
              }
            : c
        )
      );
      showToast('Đã cập nhật thông tin khách hàng.');
    },
    [showToast]
  );

  // Assistant & Voice query handler
  const handleAskAssistant = useCallback(
    async (
      promptText: string,
      history?: Array<{ role: 'user' | 'assistant'; content: string }>
    ) => {
      const result = await runAssistantQuery({
        prompt: promptText,
        history,
        orders,
        customers,
        inventory,
        notifications,
        weather,
        settings,
        apiConfig: apiKeyConfig,
      });

      if (settings.autoSpeakReply && result.replyText) {
        void speakText(result.replyText, {
          persona: settings.voicePersona,
          volume: settings.voiceVolume,
          rate: settings.voiceRate,
          pitch: settings.voicePitch,
        });
      }

      return result;
    },
    [apiKeyConfig, customers, inventory, notifications, orders, settings, weather]
  );

  // Settings & API Key & Google & Bridge handlers
  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...patch,
    }));
  }, []);

  const handleUpdateApiConfig = useCallback((next: ApiKeyManagerConfig) => {
    const saved = saveApiKeyConfig(next);
    setApiKeyConfig(saved);
  }, []);

  const handleSignInGoogle = useCallback(
    async (preferredEmail?: string) => {
      const res = await signInWithGoogleAccount({
        preferredEmail: preferredEmail || settings.googleAccountEmail,
        projectId: settings.firebaseProjectId,
      });
      if (res.success && res.user) {
        const saved = saveGoogleProfile(res.user);
        setGoogleUser(saved);
        setSettings((prev) => ({
          ...prev,
          googleAccountEmail: saved.email,
        }));
        showToast(`Đã kết nối tài khoản Google: ${saved.email}`);
      } else {
        showToast(res.errorMessage || 'Không thể đăng nhập Google.');
      }
      return res;
    },
    [settings.firebaseProjectId, settings.googleAccountEmail, showToast]
  );

  const handleSignOutGoogle = useCallback(async () => {
    await signOutGoogleAccount();
    setGoogleUser(null);
    showToast('Đã đăng xuất tài khoản Google.');
  }, [showToast]);

  const handleBackupNow = useCallback(() => {
    const entry = saveLocalBackupSnapshot({
      orders,
      customers,
      notifications,
      settings,
    });
    setLocalBackups(getLocalBackupFiles());
    showToast(`Đã sao lưu dữ liệu: ${entry.fileName}`);
    return entry;
  }, [customers, notifications, orders, settings, showToast]);

  const navItems: Array<{ id: TabId; label: string; badge?: number }> = useMemo(
    () => [
      { id: 'orders', label: 'Đơn hàng', badge: orders.length },
      { id: 'assistant', label: 'Trợ lý AI' },
      { id: 'customers', label: 'Khách hàng', badge: customers.length },
      {
        id: 'notifications',
        label: 'Thông báo',
        badge: notifications.filter((n) => !n.read).length || undefined,
      },
      { id: 'settings', label: 'Cài đặt' },
    ],
    [customers.length, notifications, orders.length]
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 select-none">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur border-b border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Icon3D name="brand" size={34} />
          <div className="min-w-0">
            <h1 className="text-sm font-bold tracking-tight text-sky-300 truncate">
              VĨ LƯƠNG Ai BUSINESS
            </h1>
            <p className="text-[11px] text-slate-400 truncate">
              {bridgeStatus.networkOnline
                ? `Mạng ổn định (${bridgeStatus.networkType.toUpperCase()}) • ${weather.temperatureC ?? 31}°C`
                : 'Đang ngoại tuyến'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {queueCount > 0 && (
            <button
              type="button"
              onClick={() => {
                clearSpeechQueue();
                stopSpeaking();
                setQueueCount(0);
                setSpeakingId(null);
                showToast('Đã dừng hàng đợi đọc thông báo.');
              }}
              className="px-2 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-medium"
            >
              Dừng đọc ({queueCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMapModalState({
                open: true,
                title: 'Bản đồ & định vị hiện tại',
                address: weather.location || '48/4/20 Đường số 6, Bình Trị Đông, TP. Hồ Chí Minh',
                lat: weather.lat,
                lng: weather.lng,
              });
            }}
            className="px-2.5 py-1.5 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-semibold"
          >
            Bản đồ
          </button>
        </div>
      </header>

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-14 left-3 right-3 z-50 mx-auto max-w-xl px-3.5 py-2.5 rounded-xl bg-sky-950/95 border border-sky-400/50 text-sky-100 text-xs font-medium shadow-lg">
          {toastMessage}
        </div>
      )}

      {/* Main Content Area (chừa khoảng trống đáy đủ cho BottomNavigationBar cố định - Lỗi #2) */}
      <main className="flex-1 overflow-y-auto pb-24 px-3 pt-3 max-w-4xl w-full mx-auto">
        {activeTab === 'orders' && (
          <TabOrders
            orders={orders}
            customers={customers}
            inventory={inventory}
            settings={settings}
            voiceOrderDraft={voiceOrderDraft}
            onClearVoiceDraft={() => setVoiceOrderDraft(null)}
            onAddOrder={handleAddOrder}
            onUpdateOrder={handleUpdateOrder}
            onDeleteOrder={handleDeleteOrder}
            onOpenInvoice={(ord) => setInvoiceOrder(ord)}
            onOpenMapForOrder={(ord) =>
              setMapModalState({
                open: true,
                title: `Giao hàng đơn ${ord.orderCode}`,
                address: ord.address || weather.location || 'TP. Hồ Chí Minh',
                destinationAddress: ord.address || '',
                lat: weather.lat,
                lng: weather.lng,
                order: ord,
              })
            }
            onShowToast={showToast}
          />
        )}

        {activeTab === 'assistant' && (
          <TabAssistant
            orders={orders}
            customers={customers}
            inventory={inventory}
            notifications={notifications}
            weather={weather}
            settings={settings}
            apiKeyConfig={apiKeyConfig}
            onAskAssistant={handleAskAssistant}
            onApplyVoiceOrderDraft={(draft) => {
              setVoiceOrderDraft(draft);
              setActiveTab('orders');
              showToast('Đã chuyển bản nháp đơn hàng sang tab Đơn hàng.');
            }}
            onOpenMaps={(dest) => {
              void openGoogleMapsDirectionsExternal({ destination: dest });
            }}
            onPlayYouTube={(query) => {
              void openYouTubeDirectPlayback({ query, title: query });
            }}
            onReadWeather={() => {
              void fetchCurrentWeather(true);
            }}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onShowToast={showToast}
          />
        )}

        {activeTab === 'customers' && (
          <TabCustomers
            customers={customers}
            orders={orders}
            onAddCustomer={handleAddCustomer}
            onUpdateCustomer={handleUpdateCustomer}
            onOpenMapForCustomer={(cust) =>
              setMapModalState({
                open: true,
                title: `Địa chỉ khách: ${cust.name}`,
                address: cust.address || 'TP. Hồ Chí Minh',
                destinationAddress: cust.address || '',
                lat: weather.lat,
                lng: weather.lng,
              })
            }
            onShowToast={showToast}
          />
        )}

        {activeTab === 'notifications' && (
          <TabNotifications
            notifications={notifications}
            weather={weather}
            settings={settings}
            speakingId={speakingId}
            isSpeakingWeather={isSpeakingWeather}
            queueCount={queueCount}
            onSpeakNotification={(item, repeatCount, isTest) => {
              enqueueNotificationSpeech(item, repeatCount, isTest);
            }}
            onStopSpeaking={() => {
              clearSpeechQueue();
              stopSpeaking();
              setSpeakingId(null);
              setQueueCount(0);
            }}
            onReadWeather={() => {
              void fetchCurrentWeather(true);
            }}
            onRefreshWeather={() => {
              void fetchCurrentWeather(false).then(() => {
                showToast('Đã cập nhật dữ liệu thời tiết mới.');
              });
            }}
            onMarkAllRead={() => {
              setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
              showToast('Đã đánh dấu tất cả thông báo là đã đọc.');
            }}
            onClearNotifications={() => {
              setNotifications([]);
              showToast('Đã xóa log thông báo.');
            }}
            onSimulateIncomingNotification={(sample) => {
              const created: NotificationItem = {
                id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                packageName: sample.packageName || 'com.zing.zalo',
                appName: sample.appName || 'Zalo',
                sender: sample.sender || 'Khách hàng',
                title: sample.title || sample.sender || 'Tin nhắn mới',
                body: sample.body,
                timestamp: new Date().toISOString(),
                read: false,
                spokenCount: 0,
              };
              setNotifications((prev) => [created, ...prev]);
              enqueueNotificationSpeech(created);
            }}
            onShowToast={showToast}
          />
        )}

        {activeTab === 'settings' && (
          <TabSettings
            settings={settings}
            apiKeyConfig={apiKeyConfig}
            googleUser={googleUser}
            bridgeStatus={bridgeStatus}
            localBackups={localBackups}
            onUpdateSettings={handleUpdateSettings}
            onUpdateApiConfig={handleUpdateApiConfig}
            onAddApiSlot={(provider) => {
              const next = addApiKeySlot(apiKeyConfig, provider);
              setApiKeyConfig(next);
              showToast('Đã thêm thẻ API mới.');
            }}
            onUpdateApiSlot={(slotId, patch) => {
              const next = updateApiKeySlot(apiKeyConfig, slotId, patch);
              setApiKeyConfig(next);
            }}
            onRemoveApiSlot={(slotId) => {
              const next = removeApiKeySlot(apiKeyConfig, slotId);
              setApiKeyConfig(next);
              showToast('Đã xóa thẻ API.');
            }}
            onResetApiStatuses={() => {
              const next = resetAllSlotStatuses(apiKeyConfig);
              setApiKeyConfig(next);
              showToast('Đã đặt lại trạng thái các thẻ API.');
            }}
            onPasteApiKey={async (slotId) => {
              const clip = await pasteApiKeyFromClipboard();
              if (clip) {
                const next = updateApiKeySlot(apiKeyConfig, slotId, { apiKey: clip });
                setApiKeyConfig(next);
                showToast('Đã dán API Key từ bộ nhớ tạm.');
              } else {
                showToast('Không tìm thấy nội dung API Key trong bộ nhớ tạm.');
              }
            }}
            onOpenFreeKeyPage={async (provider) => {
              const res = await openFreeApiKeyPage(provider);
              showToast(
                res.copiedLink
                  ? `Đã mở trang lấy Key và sao chép link: ${res.url}`
                  : `Đang mở trang lấy Key: ${res.url}`
              );
            }}
            onPreviewVoice={(persona) => {
              void previewVoicePersona(persona, settings.voiceVolume).then((r) => {
                showToast(r.message);
              });
            }}
            onScanApps={async () => {
              const scanned = await scanInstalledAppsWithIcons();
              setSettings((prev) => {
                const existingMap = new Map(
                  (prev.monitoredApps || []).map((a) => [a.packageName, a])
                );
                const merged = scanned.apps.map((app) => {
                  const old = existingMap.get(app.packageName);
                  return {
                    ...app,
                    selected: old ? old.selected : app.selected,
                  };
                });
                return {
                  ...prev,
                  monitoredApps: merged,
                };
              });
              showToast(`Đã quét ${scanned.totalCount} ứng dụng trên thiết bị.`);
            }}
            onToggleGpsSync={async () => {
              const res = await toggleOrSyncGpsAndQuickSettings(!bridgeStatus.gpsEnabled);
              showToast(res.message);
              void refreshSystemAndNetwork();
            }}
            onSignInGoogle={handleSignInGoogle}
            onSignOutGoogle={handleSignOutGoogle}
            onBackupNow={handleBackupNow}
            onShowToast={showToast}
          />
        )}
      </main>

      {/* Fixed BottomNavigationBar (Lỗi #2: cố định đáy màn hình, không trôi khi cuộn) */}
      <nav
        aria-label="Thanh điều hướng chính"
        className="fixed bottom-0 left-0 right-0 z-40 bg-slate-900/98 backdrop-blur-md border-t border-slate-800 px-1.5 py-1.5 safe-area-bottom"
      >
        <div className="max-w-4xl mx-auto grid grid-cols-5 gap-1">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-colors ${
                  isActive
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <span className="text-xs font-bold leading-tight truncate max-w-full">
                  {item.label}
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="mt-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-sky-500 text-slate-950">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Map Modal (Lỗi #6 & #7) */}
      <OsmMapModal
        isOpen={mapModalState.open}
        title={mapModalState.title}
        address={mapModalState.address}
        destinationAddress={mapModalState.destinationAddress}
        initialLat={mapModalState.lat}
        initialLng={mapModalState.lng}
        gpsEnabled={bridgeStatus.gpsEnabled}
        onToggleGps={async () => {
          const res = await toggleOrSyncGpsAndQuickSettings(!bridgeStatus.gpsEnabled);
          showToast(res.message);
          void refreshSystemAndNetwork();
          return res.enabled;
        }}
        onClose={() => setMapModalState((prev) => ({ ...prev, open: false }))}
        onShowToast={showToast}
      />

      {/* Invoice Modal (Lỗi #9: lưu PDF & JPG thật vào bộ nhớ thiết bị) */}
      <InvoiceModal
        order={invoiceOrder}
        settings={settings}
        onClose={() => setInvoiceOrder(null)}
        onShowToast={showToast}
      />
    </div>
  );
        }
                                            
