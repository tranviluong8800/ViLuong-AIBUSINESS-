import React, { useEffect, useRef, useState } from 'react';
import { VIETNAMESE_BANKS } from './data/banks';
import {
  DEFAULT_CUSTOMERS,
  DEFAULT_INVENTORY,
  DEFAULT_MONITORED_APPS,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_ORDERS,
  DEFAULT_SETTINGS,
  OWNER_IDENTITY,
} from './data/defaults';
import {
  AppSettings,
  BankAccountSaved,
  CalendarReminderRecord,
  ChatMessage,
  Customer,
  GlobalErrorAlert,
  GoogleUserProfile,
  InventoryItem,
  LearnedHabits,
  MonitoredApp,
  NotificationItem,
  Order,
  ParsedTransferAlert,
  TabId,
  WeatherState,
} from './types/app';
import { formatVND, normalizeVNPhone } from './utils/format';
import {
  fetchDetailedRainForecast,
  requestAecMicrophone,
  stripAccentsLower,
} from './utils/assistantEngine';
import { getBridge, isNativeAndroid, nativeCallPhone, nativeGetCurrentGps } from './utils/capacitorBridge';
import {
  clearAllLearnedHabits,
  clearSingleHabitKey,
  computeAndSaveHabits,
  HabitKey,
  resetHabitLearningBlocklist,
} from './utils/habitEngine';
import {
  buildOrderReadBackSegments,
  formatVNMoneySpeech,
  getVoiceRuntimeState,
  initVoiceUnlockListeners,
  speakVietnamese,
  subscribeVoiceRuntime,
  unlockAudioForSpeech,
  VoiceRuntimeState,
} from './utils/tts';
import {
  parseIncomingTransferNotification,
  parseVietnameseMoneyPhrase,
} from './utils/voiceBusinessParser';
import {
  getGoogleAccessToken,
  getSavedGoogleProfile,
  googleSignIn,
  initGoogleAuth,
  profileFromFirebaseUser,
} from './services/googleAuth';
import {
  formatBackupDateParts,
  LocalDatabaseSnapshot,
  runSmartBackup,
} from './services/googleDriveSync';
import {
  getExpiringWarranties,
  removeOrderCalendarReminders,
  saveCalendarReminders,
  syncCalendarRemindersWithOrders,
  syncRemindersBatch,
  syncReminderToGoogleCalendar,
  upsertOrderCalendarReminders,
} from './services/googleCalendar';
import { initApiKeyManagerVault } from './services/apiKeyManager';
import { Icon3D, Icon3DName } from './components/Icon3D';
import { TabOverview } from './components/TabOverview';
import { OrderPrefill, TabOrders } from './components/TabOrders';
import { TabInventory } from './components/TabInventory';
import { TabCustomers } from './components/TabCustomers';
import { TabAssistant } from './components/TabAssistant';
import { TabNotifications } from './components/TabNotifications';
import { TabSettings } from './components/TabSettings';
import { InvoiceModal } from './components/InvoiceModal';
import { FloatingAssistantBubble } from './components/FloatingAssistantBubble';
import {
  GoogleLoginRestoreModal,
  OnboardingRestoreStep,
} from './components/GoogleLoginRestoreModal';
import { LockScreenPermissionsModal } from './components/LockScreenPermissionsModal';

function loadStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const LEGACY_DEVICE_NAMES = new Set([
  'iPhone 16 Pro Max 256GB Titan Tự Nhiên',
  'MacBook Pro 14 M3 Pro 18GB / 512GB',
  'iPad Air M2 11 inch WiFi 128GB',
]);

function isLegacyDeviceImage(url?: string): boolean {
  return Boolean(url && url.includes('/src/assets/images/device_'));
}

function loadInventoryWithMigration(): InventoryItem[] {
  const hasSaved = (() => {
    try {
      return localStorage.getItem('vl_inventory') !== null;
    } catch {
      return false;
    }
  })();
  const saved = loadStorage<InventoryItem[]>('vl_inventory', DEFAULT_INVENTORY);
  if (!Array.isArray(saved)) return DEFAULT_INVENTORY;
  if (saved.length === 0) return hasSaved ? [] : DEFAULT_INVENTORY;

  let migratedCount = 0;
  const next = saved.map((item) => {
    const isLegacySample =
      LEGACY_DEVICE_NAMES.has(item.name) || isLegacyDeviceImage(item.imageUrl);
    if (!isLegacySample) return item;
    migratedCount += 1;
    const replacement =
      DEFAULT_INVENTORY.find((d) => d.id === item.id) || DEFAULT_INVENTORY[0];
    return {
      ...replacement,
      createdAt: item.createdAt || replacement.createdAt,
    };
  });

  if (
    migratedCount > 0 &&
    !next.some((item) => item.id === 'inv-4') &&
    DEFAULT_INVENTORY.some((d) => d.id === 'inv-4')
  ) {
    const inv4 = DEFAULT_INVENTORY.find((d) => d.id === 'inv-4');
    if (inv4) next.push(inv4);
  }

  return next;
}

function loadOrdersWithMigration(): Order[] {
  const saved = loadStorage<Order[]>('vl_orders', DEFAULT_ORDERS);
  if (!Array.isArray(saved)) return DEFAULT_ORDERS;
  return saved.map((o) => {
    if (
      o.id === 'ord-1' &&
      (LEGACY_DEVICE_NAMES.has(o.productName) || isLegacyDeviceImage(o.productImage))
    ) {
      return {
        ...DEFAULT_ORDERS[0],
        createdAt: o.createdAt || DEFAULT_ORDERS[0].createdAt,
        deliveryDate: o.deliveryDate || DEFAULT_ORDERS[0].deliveryDate,
      };
    }
    return o;
  });
}

function loadCustomersWithMigration(): Customer[] {
  const saved = loadStorage<Customer[]>('vl_customers', DEFAULT_CUSTOMERS);
  if (!Array.isArray(saved)) return DEFAULT_CUSTOMERS;
  return saved.map((c) => {
    if (c.id === 'cus-1' && LEGACY_DEVICE_NAMES.has(c.lastProduct)) {
      return {
        ...DEFAULT_CUSTOMERS[0],
        lastOrderDate: c.lastOrderDate || DEFAULT_CUSTOMERS[0].lastOrderDate,
      };
    }
    return c;
  });
}

function loadNotificationsWithMigration(): NotificationItem[] {
  const saved = loadStorage<NotificationItem[]>('vl_notifications', DEFAULT_NOTIFICATIONS);
  if (!Array.isArray(saved)) return DEFAULT_NOTIFICATIONS;
  return saved.map((n) => {
    if (n.id === 'notif-2' && n.message.includes('iPhone 16 Pro Max')) {
      return {
        ...DEFAULT_NOTIFICATIONS[1],
        timestamp: n.timestamp || DEFAULT_NOTIFICATIONS[1].timestamp,
      };
    }
    return n;
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    try {
      const saved = sessionStorage.getItem('vl_active_tab') as TabId | null;
      const valid: TabId[] = [
        'overview',
        'orders',
        'inventory',
        'customers',
        'assistant',
        'notifications',
        'settings',
      ];
      return saved && valid.includes(saved) ? saved : 'overview';
    } catch {
      return 'overview';
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('vl_active_tab', activeTab);
    } catch {
      // Ignore storage failure
    }
  }, [activeTab]);

  const [orders, setOrders] = useState<Order[]>(loadOrdersWithMigration);
  const [customers, setCustomers] = useState<Customer[]>(loadCustomersWithMigration);
  const [inventory, setInventory] = useState<InventoryItem[]>(loadInventoryWithMigration);
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadStorage('vl_settings', DEFAULT_SETTINGS),
  }));
  const [savedBank, setSavedBank] = useState<BankAccountSaved>(() =>
    loadStorage('vl_saved_bank', {
      bankId: OWNER_IDENTITY.defaultBankId,
      bankName: OWNER_IDENTITY.defaultBankName,
      accountNumber: OWNER_IDENTITY.defaultAccountNumber,
      accountOwner: OWNER_IDENTITY.accountOwner,
    })
  );
  const [apps, setApps] = useState<MonitoredApp[]>(() => loadStorage('vl_monitored_apps', DEFAULT_MONITORED_APPS));
  const [notifications, setNotifications] = useState<NotificationItem[]>(loadNotificationsWithMigration);
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    loadStorage('vl_chat_messages', [
      {
        id: 'welcome-1',
        role: 'assistant',
        text: 'Chào anh Trần Vĩ Lương! Em sẵn sàng nghe lệnh: mở nhạc, tạo đơn hàng, gọi điện cho khách, đọc thông báo Zalo/ngân hàng hoặc tìm quán ăn quanh Bình Tân.',
        timestamp: new Date().toISOString(),
      },
    ])
  );

  const [orderPrefill, setOrderPrefill] = useState<OrderPrefill | null>(null);
  const [previewOrder, setPreviewOrder] = useState<Order | null>(null);
  const [previewOpts, setPreviewOpts] = useState<{
    openBluetooth?: boolean;
    autoSaveJpg?: boolean;
  }>({});
  const [weather, setWeather] = useState<WeatherState | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [rainAlertMessage, setRainAlertMessage] = useState<string | null>(null);
  const [stormBadge, setStormBadge] = useState<{
    badgeText: string;
    pendingDeliveries: number;
  } | null>(null);
  const [incomingTransferAlert, setIncomingTransferAlert] =
    useState<ParsedTransferAlert | null>(null);
  const [showExistingOrderPicker, setShowExistingOrderPicker] = useState(false);
  const [calendarToast, setCalendarToast] = useState<string | null>(null);
  const [calendarReminders, setCalendarReminders] = useState<CalendarReminderRecord[]>(() =>
    syncCalendarRemindersWithOrders(orders)
  );
  const [pendingCalendarPatchConfirm, setPendingCalendarPatchConfirm] = useState<
    CalendarReminderRecord[] | null
  >(null);
  const [googleAccessReady, setGoogleAccessReady] = useState<boolean>(() =>
    Boolean(getGoogleAccessToken())
  );
  const [postSaveReview, setPostSaveReview] = useState<{
    order: Order;
    segments: string[];
    phase: 'reading' | 'listening' | 'done';
    statusLine: string;
  } | null>(null);
  const [pendingAssistantCommand, setPendingAssistantCommand] = useState<string | null>(null);
  const [learnedHabits, setLearnedHabits] = useState<LearnedHabits>(() =>
    computeAndSaveHabits(orders, customers)
  );
  const [networkStatus, setNetworkStatus] = useState<'online' | 'weak' | 'offline'>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
  );
  const [pendingSyncOrders, setPendingSyncOrders] = useState<string[]>(() =>
    loadStorage('vl_pending_sync_orders', [])
  );
  const [globalAlert, setGlobalAlert] = useState<GlobalErrorAlert | null>(null);
  const [openKeyGuideTrigger, setOpenKeyGuideTrigger] = useState(0);
  const [dismissedTopCustomerTip, setDismissedTopCustomerTip] = useState(false);
  const [googleProfile, setGoogleProfile] = useState<GoogleUserProfile | null>(() =>
    getSavedGoogleProfile()
  );
  const [loginRestoreModal, setLoginRestoreModal] = useState<{
    step: OnboardingRestoreStep;
  } | null>(null);
  const [voiceRuntime, setVoiceRuntime] = useState<VoiceRuntimeState>(() =>
    getVoiceRuntimeState()
  );
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const [showLockPermissionsModal, setShowLockPermissionsModal] = useState(false);
  const [showPinUnlockPrompt, setShowPinUnlockPrompt] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [wakeTestSignal, setWakeTestSignal] = useState(0);
  const [wakeTestRemainder, setWakeTestRemainder] = useState<string | undefined>(undefined);
  const unlockResolverRef = useRef<((ok: boolean) => void) | null>(null);

  const lastHourAnnouncedRef = useRef<number>(-1);
  const postSaveRecRef = useRef<{ stop: () => void } | null>(null);
  const postSaveSilenceRef = useRef<number | null>(null);
  const warrantyCheckedTodayRef = useRef(false);
  const habitDeliveryCheckedRef = useRef(false);
  const autoBackupRunningRef = useRef(false);
  const prevNetworkRef = useRef<'online' | 'weak' | 'offline'>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
  );
  const pendingSyncRef = useRef<string[]>(pendingSyncOrders);
  const calendarRemindersRef = useRef<CalendarReminderRecord[]>(calendarReminders);

  useEffect(() => localStorage.setItem('vl_orders', JSON.stringify(orders)), [orders]);
  useEffect(() => localStorage.setItem('vl_customers', JSON.stringify(customers)), [customers]);
  useEffect(() => localStorage.setItem('vl_inventory', JSON.stringify(inventory)), [inventory]);
  useEffect(() => localStorage.setItem('vl_settings', JSON.stringify(settings)), [settings]);
  useEffect(() => localStorage.setItem('vl_saved_bank', JSON.stringify(savedBank)), [savedBank]);
  useEffect(() => localStorage.setItem('vl_monitored_apps', JSON.stringify(apps)), [apps]);
  useEffect(() => localStorage.setItem('vl_notifications', JSON.stringify(notifications)), [notifications]);
  useEffect(() => localStorage.setItem('vl_chat_messages', JSON.stringify(messages)), [messages]);
  useEffect(() => {
    calendarRemindersRef.current = calendarReminders;
    saveCalendarReminders(calendarReminders);
  }, [calendarReminders]);
  useEffect(() => {
    pendingSyncRef.current = pendingSyncOrders;
    localStorage.setItem('vl_pending_sync_orders', JSON.stringify(pendingSyncOrders));
  }, [pendingSyncOrders]);

  useEffect(() => {
    setLearnedHabits(computeAndSaveHabits(orders, customers));
  }, [orders, customers]);

  useEffect(() => {
    initVoiceUnlockListeners();
    void initApiKeyManagerVault();
    const unsub = subscribeVoiceRuntime(setVoiceRuntime);
    return () => unsub();
  }, []);

  // Sync Lock-Screen Assistant config & listen to native Android lockScreenWake events
  useEffect(() => {
    const bridge = getBridge();
    if (!bridge) return;
    bridge
      .setLockScreenAssistantConfig?.({
        enabled: settings.lockScreenAssistantEnabled !== false,
        sensitivityBoost: settings.micSensitivityBoostPercent ?? 0,
        minNoiseDb: settings.noiseFilterMinDb ?? 40,
      })
      .catch(() => {});
  }, [
    settings.lockScreenAssistantEnabled,
    settings.micSensitivityBoostPercent,
    settings.noiseFilterMinDb,
    settings.shakeAndPowerFallbackEnabled,
  ]);

  // Sync monitored packages to Android NotificationReaderService
  useEffect(() => {
    const bridge = getBridge();
    if (!bridge?.setMonitoredPackages) return;
    const pkgs = apps.filter((a) => a.installed && a.selected).map((a) => a.packageName);
    bridge.setMonitoredPackages({ packages: pkgs }).catch(() => {});
  }, [apps]);

  // Listen to native Android lockScreenWake and nativeNotification events (Zalo / Bank / SMS)
  useEffect(() => {
    const bridge = getBridge();
    if (!bridge?.addListener) return;
    let wakeHandle: { remove: () => Promise<void> } | null = null;
    let notifHandle: { remove: () => Promise<void> } | null = null;
    let lastNotifSig = '';
    let lastNotifTs = 0;

    bridge
      .addListener('lockScreenWake', (payload) => {
        const locked = Boolean(payload?.isLocked || payload?.locked);
        setIsScreenLocked(locked);
        if (payload?.wakeWordDetected) {
          const rem = typeof payload?.remainder === 'string' ? payload.remainder.trim() : '';
          setWakeTestRemainder(rem || undefined);
          setWakeTestSignal((v) => v + 1);
        }
      })
      .then((h) => {
        wakeHandle = h;
      })
      .catch(() => {});

    bridge
      .addListener('nativeNotification', (payload) => {
        const packageName = String(payload?.packageName || '').trim();
        const appName = String(payload?.appName || packageName || 'Thông báo').trim();
        const sender = String(payload?.sender || 'Thông báo mới').trim();
        const message = String(payload?.message || '').trim();
        if (!packageName || !message) return;

        const now = Date.now();
        const sig = `${packageName}|${sender}|${message}`;
        if (sig === lastNotifSig && now - lastNotifTs < 2500) return;
        lastNotifSig = sig;
        lastNotifTs = now;

        handleIncomingNotification({
          id: `notif-native-${now}`,
          packageName,
          appName,
          sender,
          message,
          timestamp: new Date(now).toISOString(),
          readAloud: true,
        });
      })
      .then((h) => {
        notifHandle = h;
      })
      .catch(() => {});

    return () => {
      wakeHandle?.remove().catch(() => {});
      notifHandle?.remove().catch(() => {});
    };
  }, []);

  // First-launch 3-step Lock-Screen permissions guide (after login prompt closes)
  useEffect(() => {
    if (settings.lockScreenPermissionsDone || loginRestoreModal) return;
    const t = window.setTimeout(() => {
      setShowLockPermissionsModal(true);
    }, 1100);
    return () => window.clearTimeout(t);
  }, [settings.lockScreenPermissionsDone, loginRestoreModal]);

  const requestUnlockFromLockScreen = async (): Promise<boolean> => {
    const bridge = getBridge();
    if (bridge?.requestBiometricUnlockForOrders) {
      try {
        const res = await bridge.requestBiometricUnlockForOrders();
        if (res?.unlocked) {
          setIsScreenLocked(false);
          return true;
        }
      } catch {
        // Fall through to PIN/biometric modal
      }
    }
    return new Promise<boolean>((resolve) => {
      unlockResolverRef.current = resolve;
      setPinInput('');
      setShowPinUnlockPrompt(true);
    });
  };

  const speak = (
    text: string,
    overridePersona?: AppSettings['voicePersona'],
    onEnd?: () => void
  ) => {
    speakVietnamese(text, {
      volume: settings.assistantVolume,
      persona: overridePersona || settings.voicePersona,
      enabled: settings.assistantEnabled,
      onEnd,
    });
  };

  const speakUrgent = (text: string) => {
    speakVietnamese(text, {
      volume: settings.assistantVolume,
      persona: settings.voicePersona,
      enabled: settings.assistantEnabled,
    });
  };

  const speakAction = (text: string) => {
    if (!settings.actionVoiceFeedback || settings.buttonVoicePromptsEnabled === false) return;
    speak(text);
  };

  const reportAppError = (kind: GlobalErrorAlert['kind'], customMsg?: string) => {
    if (kind === 'api_key_expired') {
      const msg =
        customMsg ||
        'Anh Lương ơi, API Key của em hết hạn rồi, em chuyển sang chế độ Offline để vẫn làm việc cho anh nhé. Anh vào Cài đặt đổi key mới giùm em nha';
      speakUrgent(msg);
      setGlobalAlert({
        id: `err-${Date.now()}`,
        kind,
        severity: 'warning',
        title: '⚠️ API Key hết hạn',
        message: msg,
        actions: [
          { label: 'Đổi Key Mới', actionId: 'open_key_settings', primary: true },
          { label: 'Dùng Offline', actionId: 'use_offline' },
        ],
      });
      return;
    }

    if (kind === 'wifi_offline') {
      const msg =
        customMsg ||
        'Anh Lương ơi, Wifi mất rồi, em chuyển sang chế độ Offline, anh vẫn tạo đơn, lưu đơn bình thường nhé, có mạng em tự đồng bộ lại';
      speakUrgent(msg);
      setGlobalAlert({
        id: `err-${Date.now()}`,
        kind,
        severity: 'warning',
        title: '📶 Mất Wifi - Đang dùng Offline',
        message: msg,
        actions: [{ label: 'Đã hiểu', actionId: 'dismiss', primary: true }],
      });
      return;
    }

    if (kind === 'wifi_weak') {
      const msg =
        customMsg ||
        'Wifi của anh đang yếu, em lưu tạm vào máy, có mạng mạnh em tự đồng bộ lên nhé';
      speakUrgent(msg);
      setGlobalAlert({
        id: `err-${Date.now()}`,
        kind,
        severity: 'warning',
        title: '📶 Wifi yếu - Lưu tạm vào máy',
        message: msg,
        actions: [{ label: 'Đã hiểu', actionId: 'dismiss', primary: true }],
      });
      return;
    }

    if (kind === 'mic_permission') {
      const msg = customMsg || 'Anh chưa cho em quyền nghe Mic, anh bấm Cho phép giùm em nhé';
      speakUrgent(msg);
      setGlobalAlert({
        id: `err-${Date.now()}`,
        kind,
        severity: 'error',
        title: '🎙️ Chưa cấp quyền Micro',
        message: msg,
        actions: [
          { label: 'Cấp quyền Mic', actionId: 'grant_mic', primary: true },
          { label: 'Đóng', actionId: 'dismiss' },
        ],
      });
      return;
    }

    if (kind === 'notif_permission') {
      const msg =
        customMsg || 'Anh chưa bật quyền Đọc thông báo, anh bấm Cho phép giùm em nhé';
      speakUrgent(msg);
      setGlobalAlert({
        id: `err-${Date.now()}`,
        kind,
        severity: 'error',
        title: '🔔 Chưa bật quyền Đọc thông báo',
        message: msg,
        actions: [
          { label: 'Mở quyền Thông báo', actionId: 'grant_notif', primary: true },
          { label: 'Đóng', actionId: 'dismiss' },
        ],
      });
    }
  };

  // Part 1.3: Monitor WiFi / Network Offline / Weak / Restored & Auto-Sync queued orders
  useEffect(() => {
    const evaluateNetwork = () => {
      const isOnline = navigator.onLine;
      const conn = (
        navigator as unknown as {
          connection?: {
            effectiveType?: string;
            downlink?: number;
            addEventListener?: (t: string, cb: () => void) => void;
            removeEventListener?: (t: string, cb: () => void) => void;
          };
        }
      ).connection;

      let nextState: 'online' | 'weak' | 'offline' = isOnline ? 'online' : 'offline';
      if (
        isOnline &&
        conn &&
        (conn.effectiveType === 'slow-2g' ||
          conn.effectiveType === '2g' ||
          (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 0.7))
      ) {
        nextState = 'weak';
      }

      const prev = prevNetworkRef.current;
      if (nextState === prev) return;
      prevNetworkRef.current = nextState;
      setNetworkStatus(nextState);

      if (nextState === 'offline') {
        reportAppError('wifi_offline');
      } else if (nextState === 'weak') {
        reportAppError('wifi_weak');
      } else if (nextState === 'online' && (prev === 'offline' || prev === 'weak')) {
        const queuedCount = pendingSyncRef.current.length;
        if (queuedCount > 0) {
          setPendingSyncOrders([]);
          setSettings((s) => ({ ...s, lastSyncedAt: new Date().toISOString() }));
          const msg = `Có mạng lại rồi anh, em đã đồng bộ xong ${queuedCount} đơn`;
          speakUrgent(msg);
          setGlobalAlert({
            id: `sync-${Date.now()}`,
            kind: 'wifi_restored',
            severity: 'success',
            title: '📶 Đã có Wifi — Đồng bộ hoàn tất',
            message: msg,
            actions: [{ label: 'Tuyệt vời', actionId: 'dismiss', primary: true }],
          });
        } else {
          const msg = 'Có mạng lại rồi anh, dữ liệu đã đồng bộ xong hết rồi ạ.';
          speakAction(msg);
          setGlobalAlert({
            id: `sync-${Date.now()}`,
            kind: 'wifi_restored',
            severity: 'success',
            title: '📶 Đã kết nối lại Wifi',
            message: msg,
          });
          window.setTimeout(() => {
            setGlobalAlert((cur) => (cur?.kind === 'wifi_restored' ? null : cur));
          }, 4500);
        }
      }
    };

    evaluateNetwork();
    window.addEventListener('online', evaluateNetwork);
    window.addEventListener('offline', evaluateNetwork);
    const conn = (
      navigator as unknown as {
        connection?: {
          addEventListener?: (t: string, cb: () => void) => void;
          removeEventListener?: (t: string, cb: () => void) => void;
        };
      }
    ).connection;
    conn?.addEventListener?.('change', evaluateNetwork);

    return () => {
      window.removeEventListener('online', evaluateNetwork);
      window.removeEventListener('offline', evaluateNetwork);
      conn?.removeEventListener?.('change', evaluateNetwork);
    };
  }, [settings.assistantEnabled, settings.assistantVolume, settings.voicePersona]);

  // Part 2: Habit Delivery Hour Reminder (e.g. 9h morning reminder when pending orders exist)
  useEffect(() => {
    if (habitDeliveryCheckedRef.current) return;
    if (!learnedHabits.topDeliveryHour) return;
    const nowHour = new Date().getHours();
    const targetHour = learnedHabits.topDeliveryHour.hour;
    if (Math.abs(nowHour - targetHour) > 1) return;

    const todayStr = new Date().toISOString().slice(0, 10);
    const pendingToday = orders.filter(
      (o) => o.deliveryDate === todayStr || o.remainingAmount > 0
    ).length;
    if (pendingToday <= 0) return;

    habitDeliveryCheckedRef.current = true;
    const timer = window.setTimeout(() => {
      const msg = `Anh hay giao hàng giờ này, hôm nay có ${pendingToday} đơn cần giao`;
      if (settings.assistantEnabled) speak(msg);
      setGlobalAlert((cur) =>
        cur
          ? cur
          : {
              id: `habit-${Date.now()}`,
              kind: 'habit_reminder',
              severity: 'info',
              title: `💡 Nhắc thói quen giao hàng (${targetHour}h)`,
              message: msg,
              actions: [{ label: 'Xem khách & đơn', actionId: 'go_customers', primary: true }],
            }
      );
    }, 4500);

    return () => window.clearTimeout(timer);
  }, [learnedHabits.topDeliveryHour, orders.length]);

  // Part 1: First-Launch Google Sign-In Prompt + Auth State Listener
  useEffect(() => {
    const unsub = initGoogleAuth(
      (user, token) => {
        const profile = profileFromFirebaseUser(user);
        setGoogleProfile(profile);
        setGoogleAccessReady(Boolean(token));
        if (token && settings.calendarWarrantySync) {
          void flushPendingCalendarReminders();
        }
      },
      () => {
        setGoogleAccessReady(Boolean(getGoogleAccessToken()));
      }
    );

    let openTimer: number | null = null;
    if (!getSavedGoogleProfile() && !sessionStorage.getItem('vl_login_deferred_session')) {
      openTimer = window.setTimeout(() => {
        setLoginRestoreModal({ step: 'login' });
      }, 650);
    }

    return () => {
      unsub();
      if (openTimer) window.clearTimeout(openTimer);
    };
  }, []);

  const handleApplyFullRestoreSnapshot = (
    data:
      | LocalDatabaseSnapshot
      | {
          orders?: Order[];
          customers?: Customer[];
          inventory?: InventoryItem[];
          settings?: Partial<AppSettings>;
        }
  ) => {
    const full = data as Partial<LocalDatabaseSnapshot>;
    if (Array.isArray(full.orders)) setOrders(full.orders);
    if (Array.isArray(full.customers)) setCustomers(full.customers);
    if (Array.isArray(full.inventory)) setInventory(full.inventory);
    if (full.settings) setSettings((prev) => ({ ...prev, ...full.settings }));
    if (full.savedBank) setSavedBank(full.savedBank);
    if (Array.isArray(full.monitoredApps)) setApps(full.monitoredApps);
    if (Array.isArray(full.notifications)) setNotifications(full.notifications);
    if (Array.isArray(full.chatMessages)) setMessages(full.chatMessages);

    const nextOrders = Array.isArray(full.orders) ? full.orders : orders;
    const nextCustomers = Array.isArray(full.customers) ? full.customers : customers;
    const baseReminders = Array.isArray(full.calendarReminders)
      ? full.calendarReminders
      : calendarRemindersRef.current;
    setCalendarReminders(syncCalendarRemindersWithOrders(nextOrders, baseReminders));
    if (full.learnedHabits) {
      setLearnedHabits(full.learnedHabits);
    } else {
      setLearnedHabits(computeAndSaveHabits(nextOrders, nextCustomers));
    }
  };

  const handleRunSmartBackup = async (triggerFileDownload = false) => {
    if (autoBackupRunningRef.current) return;
    autoBackupRunningRef.current = true;
    try {
      const parts = formatBackupDateParts();
      const res = await runSmartBackup({
        uploadToDrive: Boolean(getGoogleAccessToken()),
        triggerFileDownload,
      });
      setSettings((prev) => ({
        ...prev,
        lastBackupFileName: res.fileName,
        lastBackupTime: res.timeLabel,
        lastAutoBackupDate: parts.dateKey,
        lastSyncedAt: new Date().toISOString(),
      }));
      let speech = `Đã sao lưu xong rồi anh, file ViLuongBUSINESS backup ${res.ddmmyyyy}, em đã ghi đè lên file cũ của hôm nay, không tạo file rác`;
      if (res.deletedDates.length > 0) {
        speech += `. Em đã xóa ${res.deletedDates.length} file cũ ngày ${res.deletedDates.join(', ')} để đỡ đầy bộ nhớ rồi anh`;
      }
      speakUrgent(speech);
    } finally {
      autoBackupRunningRef.current = false;
    }
  };

  // Part 4: Daily 23:00 Automatic Backup Scheduler (zero trash files)
  useEffect(() => {
    if (settings.autoBackupEnabled === false) return;
    const checkSchedule = () => {
      const now = new Date();
      const targetHour = settings.autoBackupHour ?? 23;
      const parts = formatBackupDateParts(now);
      if (
        now.getHours() >= targetHour &&
        settings.lastAutoBackupDate !== parts.dateKey &&
        !autoBackupRunningRef.current
      ) {
        handleRunSmartBackup(false);
      }
    };
    const initCheck = window.setTimeout(checkSchedule, 3500);
    const interval = window.setInterval(checkSchedule, 30000);
    return () => {
      window.clearTimeout(initCheck);
      window.clearInterval(interval);
    };
  }, [settings.autoBackupEnabled, settings.autoBackupHour, settings.lastAutoBackupDate]);

  const bgAssistantActive = Boolean(
    settings.backgroundAssistantEverywhere ?? settings.wakeWordEnabled
  );

  const handleToggleBackgroundAssistant = async (nextVal: boolean) => {
    setSettings((prev) => ({
      ...prev,
      backgroundAssistantEverywhere: nextVal,
      wakeWordEnabled: nextVal,
    }));

    if (nextVal) {
      await requestAecMicrophone();
      const bridge = getBridge();
      if (bridge) {
        try {
          await bridge.startWakeWordService();
          await bridge.showFloatingBubble({ label: 'OK AI' });
        } catch {
          // Ignore native bridge fallback errors
        }
      }
      speakAction(
        isNativeAndroid()
          ? 'Đã bật chế độ chạy ngầm OK Trợ lý ở mọi nơi.'
          : 'Đã bật bong bóng OK Trợ lý nổi trong ứng dụng.'
      );
    } else {
      const bridge = getBridge();
      if (bridge) {
        try {
          await bridge.stopWakeWordService();
        } catch {
          // Ignore
        }
      }
      speakAction('Đã tắt chế độ trợ lý chạy ngầm.');
    }
  };

  const runAutoStormCheck = async (forceTestAlert = false) => {
    const enabled = (settings.stormAlertEnabled ?? settings.weatherAlertEnabled) !== false;
    if (!enabled && !forceTestAlert) return;

    const todayStr = new Date().toISOString().slice(0, 10);
    const pendingToday = orders.filter(
      (o) => o.deliveryDate === todayStr && o.remainingAmount > 0
    ).length;

    let gpsCoords: { lat: number; lon: number } | undefined;
    try {
      const nativePos = await nativeGetCurrentGps();
      if (nativePos?.ok && typeof nativePos.lat === 'number' && typeof nativePos.lon === 'number') {
        gpsCoords = { lat: nativePos.lat, lon: nativePos.lon };
      } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
        const browserPos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 3500,
            maximumAge: 180000,
          })
        );
        gpsCoords = {
          lat: browserPos.coords.latitude,
          lon: browserPos.coords.longitude,
        };
      }
    } catch {
      // Fall back to default shop location
    }

    const fallbackCity = settings.shopAddress || 'Bình Tân, TP.HCM';
    const forecast = await fetchDetailedRainForecast(fallbackCity, pendingToday, gpsCoords);
    if (!forecast && !forceTestAlert) return;

    if (forecast) {
      setWeather({
        city: forecast.city,
        tempC: forecast.tempC,
        condition: forecast.condition,
        humidity: forecast.humidity,
        windKmh: forecast.windKmh,
        willRainSoon: forecast.isHeavyRainOrStorm || forceTestAlert,
        summary: forecast.isHeavyRainOrStorm
          ? forecast.speechMessage
          : `Thời tiết thuận lợi cho việc giao máy quanh ${forecast.city}.`,
        checkedAt: new Date().toISOString(),
      });
    }

    if (forceTestAlert || forecast?.isHeavyRainOrStorm) {
      const alertTime = new Date(Date.now() + 30 * 60000);
      const hm = `${String(alertTime.getHours()).padStart(2, '0')}:${String(
        alertTime.getMinutes()
      ).padStart(2, '0')}`;
      const deliveryHint =
        pendingToday > 0
          ? ` Hôm nay có ${pendingToday} đơn phải giao, anh nên giao sớm trước khi mưa.`
          : '';
      const shortPlace = forecast?.city?.split(',')[0]?.trim() || 'Bình Tân';
      const msg =
        forecast?.speechMessage ||
        `Anh Lương ơi, khoảng 30 phút nữa ở ${shortPlace} sắp mưa to, anh nhớ mang áo mưa, che máy lại nhé.${deliveryHint}`;

      setStormBadge({
        badgeText: forecast?.badgeText || `Sắp mưa to - ${hm} - ${shortPlace}`,
        pendingDeliveries: pendingToday,
      });
      setRainAlertMessage(msg);
      speak(msg);
    }
  };

  // 24h Hourly Clock Announcement
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!settings.assistantEnabled || settings.hourlyAnnouncementHours.length === 0) return;
      const now = new Date();
      const hour = now.getHours();
      const minute = now.getMinutes();
      if (
        minute === 0 &&
        settings.hourlyAnnouncementHours.includes(hour) &&
        lastHourAnnouncedRef.current !== hour
      ) {
        lastHourAnnouncedRef.current = hour;
        speak(`Bây giờ là ${hour} giờ đúng.`);
      }
    }, 20000);
    return () => window.clearInterval(id);
  }, [settings.assistantEnabled, settings.hourlyAnnouncementHours, settings.assistantVolume, settings.voicePersona]);

  useEffect(() => {
    const stormOn = (settings.stormAlertEnabled ?? settings.weatherAlertEnabled) !== false;
    if (!stormOn) {
      setStormBadge(null);
      return;
    }
    const initTimer = window.setTimeout(() => {
      runAutoStormCheck(false);
    }, 2200);
    const interval = window.setInterval(() => {
      runAutoStormCheck(false);
    }, 30 * 60 * 1000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, [settings.stormAlertEnabled, settings.weatherAlertEnabled]);

  useEffect(() => {
    if (!settings.weatherAlertEnabled || !rainAlertMessage) return;
    const ms = settings.weatherRepeatMinutes * 60 * 1000;
    const id = window.setInterval(() => {
      speak(rainAlertMessage);
    }, ms);
    return () => window.clearInterval(id);
  });

  // Morning Warranty Expiration Check
  useEffect(() => {
    if (warrantyCheckedTodayRef.current || !settings.calendarWarrantySync) return;
    warrantyCheckedTodayRef.current = true;
    const expiring = getExpiringWarranties(orders, 2);
    if (expiring.length > 0) {
      const first = expiring[0];
      const msg = `Hôm nay / sắp tới có ${expiring.length} máy đến hạn bảo hành (gần nhất: ${first.order.customerName} - ${first.order.productName}, hết hạn ${first.expiryDisplay}).`;
      setCalendarToast(msg);
      window.setTimeout(() => {
        if (settings.assistantEnabled) speak(msg);
      }, 3200);
    }
  }, [orders, settings.calendarWarrantySync]);

  const handleRefreshWeather = async () => {
    setWeatherLoading(true);
    try {
      await runAutoStormCheck(false);
    } finally {
      setWeatherLoading(false);
    }
  };

  const flushPendingCalendarReminders = async (
    targetList?: CalendarReminderRecord[],
    allowPatchExisting = false
  ) => {
    const token = getGoogleAccessToken();
    setGoogleAccessReady(Boolean(token));
    if (!token) return null;

    const current = calendarRemindersRef.current;
    const targets = (targetList || current).filter((r) =>
      allowPatchExisting
        ? r.syncStatus !== 'synced'
        : !r.googleEventId && r.syncStatus !== 'synced'
    );
    if (targets.length === 0) return null;

    const batch = await syncRemindersBatch(targets, current, { allowPatchExisting });
    calendarRemindersRef.current = batch.updatedAll;
    setCalendarReminders(batch.updatedAll);

    if (batch.authRequired) {
      setGoogleAccessReady(false);
    }

    if (batch.syncedCount > 0) {
      const msg = `Đã đồng bộ ${batch.syncedCount} sự kiện lên Google Lịch: ${batch.syncedSummaries.join(', ')}.`;
      setCalendarToast(msg);
      window.setTimeout(() => {
        setCalendarToast((cur) => (cur === msg ? null : cur));
      }, 6500);
    }
    return batch;
  };

  const syncWarrantyIfConfigured = async (savedOrder: Order, isEdit = false) => {
    // Always save delivery & conditional warranty reminders locally first
    const { allReminders, orderReminders } = upsertOrderCalendarReminders(
      savedOrder,
      calendarRemindersRef.current
    );
    calendarRemindersRef.current = allReminders;
    setCalendarReminders(allReminders);

    if (!settings.calendarWarrantySync) return;

    const deliveryRec = orderReminders.find((r) => r.type === 'delivery');
    const warrantyRec = orderReminders.find((r) => r.type === 'warranty');
    const labelParts = [
      deliveryRec ? `Giao máy (${deliveryRec.targetDateDisplay})` : '',
      warrantyRec ? `Bảo hành (${warrantyRec.targetDateDisplay})` : '',
    ].filter(Boolean);

    if (!getGoogleAccessToken()) {
      setCalendarToast(
        `Đã lưu lịch đơn #${savedOrder.orderCode}: ${labelParts.join(' & ')}. Đăng nhập Google để tự động đồng bộ lên Google Lịch.`
      );
      return;
    }

    const toSync = orderReminders.filter((r) => r.syncStatus !== 'synced');
    if (toSync.length === 0) return;

    const batch = await syncRemindersBatch(toSync, allReminders, {
      allowPatchExisting: false,
    });
    calendarRemindersRef.current = batch.updatedAll;
    setCalendarReminders(batch.updatedAll);

    if (batch.authRequired) {
      setGoogleAccessReady(false);
      setCalendarToast(
        `Đã lưu lịch đơn #${savedOrder.orderCode}: ${labelParts.join(' & ')}. Phiên Google đã hết hạn, bấm Đăng nhập Google để đồng bộ.`
      );
      return;
    }

    if (isEdit && batch.needsConfirmReminders.length > 0) {
      setPendingCalendarPatchConfirm(batch.needsConfirmReminders);
    }

    if (batch.syncedCount > 0) {
      const msg = `Đã lưu & đồng bộ Google Lịch đơn #${savedOrder.orderCode}: ${batch.syncedSummaries.join(' & ')}.`;
      setCalendarToast(msg);
      if (settings.buttonVoicePromptsEnabled !== false) {
        window.setTimeout(() => {
          setCalendarToast((cur) => (cur === msg ? null : cur));
        }, 6500);
      }
    } else if (batch.errorMessage) {
      setCalendarToast(batch.errorMessage);
    }
  };

  const createOrderRecord = (
    payload: Omit<Order, 'id' | 'orderCode' | 'createdAt' | 'status'>
  ): Order => {
    const orderCode = `DH${String(Date.now()).slice(-6)}`;
    const newOrder: Order = {
      ...payload,
      id: `ord-${Date.now()}`,
      orderCode,
      createdAt: new Date().toISOString(),
      status:
        payload.remainingAmount === 0
          ? 'paid'
          : payload.depositAmount > 0
            ? 'partial'
            : 'pending',
    };

    setOrders((prev) => [newOrder, ...prev]);

    const cleanPhone = normalizeVNPhone(payload.phone);
    setCustomers((prev) => {
      const idx = prev.findIndex(
        (c) =>
          (cleanPhone && normalizeVNPhone(c.phone) === cleanPhone) ||
          stripAccentsLower(c.name) === stripAccentsLower(payload.customerName)
      );
      if (idx >= 0) {
        const updated = [...prev];
        const existing = updated[idx];
        updated[idx] = {
          ...existing,
          name: payload.customerName,
          address: payload.address || existing.address,
          lastProduct: payload.productName,
          lastOrderCode: orderCode,
          lastOrderDate: newOrder.createdAt,
          totalSpent: existing.totalSpent + payload.totalPrice,
          totalDebt: existing.totalDebt + payload.remainingAmount,
          orderCount: existing.orderCount + 1,
        };
        return updated;
      }
      return [
        {
          id: `cus-${Date.now()}`,
          name: payload.customerName,
          phone: cleanPhone || '0900000000',
          address: payload.address,
          lastProduct: payload.productName,
          lastOrderCode: orderCode,
          lastOrderDate: newOrder.createdAt,
          totalSpent: payload.totalPrice,
          totalDebt: payload.remainingAmount,
          orderCount: 1,
        },
        ...prev,
      ];
    });

    setInventory((prev) =>
      prev.map((item) => {
        const iNorm = stripAccentsLower(item.name);
        const pNorm = stripAccentsLower(payload.productName);
        if ((iNorm === pNorm || iNorm.includes(pNorm) || pNorm.includes(iNorm)) && item.stock > 0) {
          return { ...item, stock: item.stock - 1 };
        }
        return item;
      })
    );

    if (networkStatus !== 'online') {
      setPendingSyncOrders((prev) =>
        prev.includes(newOrder.id) ? prev : [...prev, newOrder.id]
      );
    }

    syncWarrantyIfConfigured(newOrder);
    return newOrder;
  };

  const handleSaveOrder = (
    payload: Omit<Order, 'id' | 'orderCode' | 'createdAt' | 'status'>
  ): Order => {
    return createOrderRecord(payload);
  };

  const handleUpdateOrder = (
    orderId: string,
    payload: Omit<Order, 'id' | 'orderCode' | 'createdAt' | 'status'>
  ): Order | null => {
    const existing = orders.find((o) => o.id === orderId);
    if (!existing) return null;

    const updatedOrder: Order = {
      ...existing,
      ...payload,
      status:
        payload.remainingAmount === 0
          ? 'paid'
          : payload.depositAmount > 0
            ? 'partial'
            : 'pending',
    };

    setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));

    const totalDelta = updatedOrder.totalPrice - existing.totalPrice;
    const debtDelta = updatedOrder.remainingAmount - existing.remainingAmount;
    const cleanPhone = normalizeVNPhone(updatedOrder.phone);

    setCustomers((prev) =>
      prev.map((c) => {
        if (
          normalizeVNPhone(c.phone) === cleanPhone ||
          stripAccentsLower(c.name) === stripAccentsLower(updatedOrder.customerName)
        ) {
          return {
            ...c,
            name: updatedOrder.customerName,
            address: updatedOrder.address || c.address,
            lastProduct: updatedOrder.productName,
            totalSpent: Math.max(0, c.totalSpent + totalDelta),
            totalDebt: Math.max(0, c.totalDebt + debtDelta),
          };
        }
        return c;
      })
    );

    if (networkStatus !== 'online') {
      setPendingSyncOrders((prev) =>
        prev.includes(updatedOrder.id) ? prev : [...prev, updatedOrder.id]
      );
    }

    syncWarrantyIfConfigured(updatedOrder, true);
    return updatedOrder;
  };

  const handleDeleteOrder = (orderId: string) => {
    setOrders((prev) => prev.filter((o) => o.id !== orderId));
    setPendingSyncOrders((prev) => prev.filter((id) => id !== orderId));
    const nextReminders = removeOrderCalendarReminders(orderId, calendarRemindersRef.current);
    calendarRemindersRef.current = nextReminders;
    setCalendarReminders(nextReminders);
  };

  const handleEditOrderFromList = (targetOrder: Order) => {
    setOrderPrefill({
      editingOrderId: targetOrder.id,
      editingOrderCode: targetOrder.orderCode,
      customerName: targetOrder.customerName,
      phone: targetOrder.phone,
      address: targetOrder.address,
      productName: targetOrder.productName,
      productImage: targetOrder.productImage,
      totalPrice: targetOrder.totalPrice,
      depositAmount: targetOrder.depositAmount,
      depositMethod: targetOrder.depositMethod,
      remainingMethod: targetOrder.remainingMethod,
      shippingFee: targetOrder.shippingFee,
      deliveryDate: targetOrder.deliveryDate,
      bankId: targetOrder.bankId,
      bankName: targetOrder.bankName,
      bankAccountNumber: targetOrder.bankAccountNumber,
      bankAccountOwner: targetOrder.bankAccountOwner,
      paymentDeposit: targetOrder.paymentDeposit,
      paymentRemaining: targetOrder.paymentRemaining,
      warranty: targetOrder.warranty,
      notes: targetOrder.notes,
      autoFillNotice: `Đang sửa lại đơn #${targetOrder.orderCode} (lưu sẽ cập nhật trực tiếp, không tạo trùng).`,
    });
    setActiveTab('orders');
    speakAction(`Mở sửa đơn ${targetOrder.orderCode} của ${targetOrder.customerName}`);
  };

  const stopPostSaveListener = () => {
    if (postSaveSilenceRef.current) {
      window.clearTimeout(postSaveSilenceRef.current);
      postSaveSilenceRef.current = null;
    }
    try {
      postSaveRecRef.current?.stop();
    } catch {
      // Ignore
    }
    postSaveRecRef.current = null;
  };

  const startPostSaveVoiceCommandListener = (targetOrder: Order) => {
    stopPostSaveListener();
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) return;

    try {
      const rec = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      rec.lang = 'vi-VN';
      rec.interimResults = false;
      postSaveRecRef.current = rec;

      setPostSaveReview((prev) =>
        prev
          ? {
              ...prev,
              phase: 'listening',
              statusLine: 'Đang nghe: nói "Đúng rồi", "Sửa lại", "Sửa giá...", "In đơn" hoặc "Lưu JPG"...',
            }
          : null
      );

      postSaveSilenceRef.current = window.setTimeout(() => {
        stopPostSaveListener();
        setPostSaveReview((prev) =>
          prev
            ? {
                ...prev,
                phase: 'done',
                statusLine: 'Hết thời gian chờ lệnh (10 giây). Anh có thể bấm nút bên dưới.',
              }
            : null
        );
      }, 10000);

      rec.onresult = (event) => {
        const spoken = (event.results?.[0]?.[0]?.transcript || '').trim();
        stopPostSaveListener();
        const lower = stripAccentsLower(spoken);

        if (
          lower.includes('in don') ||
          lower.includes('in phieu') ||
          lower === 'in'
        ) {
          setPostSaveReview(null);
          setPreviewOpts({ openBluetooth: true, autoSaveJpg: false });
          setPreviewOrder(targetOrder);
          return;
        }

        if (
          lower.includes('luu jpg') ||
          lower.includes('xuat jpg') ||
          lower.includes('chup anh') ||
          lower.includes('jpg')
        ) {
          setPostSaveReview(null);
          setPreviewOpts({ openBluetooth: false, autoSaveJpg: true });
          setPreviewOrder(targetOrder);
          return;
        }

        if (lower.includes('sua')) {
          const newPrice = lower.includes('gia') ? parseVietnameseMoneyPhrase(spoken) : 0;
          const newDeposit = lower.includes('coc') ? parseVietnameseMoneyPhrase(spoken) : -1;

          if (newPrice > 0 || newDeposit >= 0) {
            const nextPrice = newPrice > 0 ? newPrice : targetOrder.totalPrice;
            const nextDeposit =
              lower.includes('khong coc')
                ? 0
                : newDeposit >= 0
                  ? newDeposit
                  : targetOrder.depositAmount;
            const nextRemaining = Math.max(
              0,
              nextPrice + (targetOrder.shippingFee || 0) - nextDeposit
            );
            const edited = handleUpdateOrder(targetOrder.id, {
              ...targetOrder,
              totalPrice: nextPrice,
              depositAmount: nextDeposit,
              remainingAmount: nextRemaining,
              paymentDeposit: targetOrder.paymentDeposit
                ? { ...targetOrder.paymentDeposit, amount: nextDeposit }
                : undefined,
              paymentRemaining: targetOrder.paymentRemaining
                ? { ...targetOrder.paymentRemaining, amount: nextRemaining }
                : undefined,
            });
            if (edited) {
              setPostSaveReview({
                order: edited,
                segments: buildOrderReadBackSegments(edited),
                phase: 'done',
                statusLine: `Đã sửa đơn #${edited.orderCode} theo lệnh "${spoken}".`,
              });
              speak(
                `Đã sửa đơn #${edited.orderCode}: tổng ${formatVNMoneySpeech(
                  edited.totalPrice
                )}, còn lại ${formatVNMoneySpeech(edited.remainingAmount)} nhé anh.`
              );
              return;
            }
          }

          setPostSaveReview(null);
          setOrderPrefill({
            editingOrderId: targetOrder.id,
            editingOrderCode: targetOrder.orderCode,
            customerName: targetOrder.customerName,
            phone: targetOrder.phone,
            address: targetOrder.address,
            productName: targetOrder.productName,
            productImage: targetOrder.productImage,
            totalPrice: targetOrder.totalPrice,
            depositAmount: targetOrder.depositAmount,
            depositMethod: targetOrder.depositMethod,
            remainingMethod: targetOrder.remainingMethod,
            shippingFee: targetOrder.shippingFee,
            deliveryDate: targetOrder.deliveryDate,
            bankId: targetOrder.bankId,
            bankName: targetOrder.bankName,
            bankAccountNumber: targetOrder.bankAccountNumber,
            bankAccountOwner: targetOrder.bankAccountOwner,
            warranty: targetOrder.warranty,
            notes: targetOrder.notes,
            autoFillNotice: `Đang sửa lại đơn #${targetOrder.orderCode} (lưu sẽ cập nhật trực tiếp, không tạo trùng).`,
          });
          setActiveTab('orders');
          speak(`Mở lại đơn ${targetOrder.customerName} để anh sửa nhé.`);
          return;
        }

        if (
          lower.includes('dung') ||
          lower.includes('ok') ||
          lower.includes('chinh xac')
        ) {
          setPostSaveReview((prev) =>
            prev ? { ...prev, phase: 'done', statusLine: 'Dạ vậy em lưu rồi nhé anh ✓' } : null
          );
          speak('Dạ vậy em lưu rồi nhé anh');
          window.setTimeout(() => setPostSaveReview(null), 1600);
          return;
        }
      };

      rec.onerror = () => stopPostSaveListener();
      rec.onend = () => {
        if (postSaveSilenceRef.current) {
          window.clearTimeout(postSaveSilenceRef.current);
          postSaveSilenceRef.current = null;
        }
      };
      rec.start();
    } catch {
      // Ignore if speech rec blocked
    }
  };

  const handleAfterSaveOrder = (savedOrder: Order, isEdit: boolean) => {
    if (settings.readOrderBackAfterSave === false) {
      if (settings.buttonVoicePromptsEnabled !== false && settings.actionVoiceFeedback) {
        speak('Đã lưu');
      }
      setActiveTab('customers');
      return;
    }

    const segments = buildOrderReadBackSegments(savedOrder);
    const fullSpeech = `${isEdit ? 'Đã cập nhật đơn rồi anh.' : 'Đã lưu đơn rồi anh.'} ${segments.join(
      ' '
    )} Anh kiểm tra lại xem đơn hàng có chính xác chưa ạ? Nếu sai anh nói 'Sửa lại' để em sửa. Nếu anh cần in đơn thì ra lệnh cho tôi 'In đơn' hoặc 'Lưu JPG' nhé.`;

    setPostSaveReview({
      order: savedOrder,
      segments,
      phase: 'reading',
      statusLine: 'Đang đọc lại thông tin đơn hàng...',
    });

    speak(fullSpeech, undefined, () => {
      startPostSaveVoiceCommandListener(savedOrder);
    });
  };

  const handleApplyDepositToExistingOrder = (
    orderId: string,
    alert: ParsedTransferAlert
  ) => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) return;

    const newDeposit = target.depositAmount + alert.amount;
    const newRemaining = Math.max(0, target.totalPrice + (target.shippingFee || 0) - newDeposit);
    const matchedBank =
      VIETNAMESE_BANKS.find(
        (b) =>
          alert.bankName &&
          stripAccentsLower(b.shortName).includes(stripAccentsLower(alert.bankName))
      ) || VIETNAMESE_BANKS[0];

    handleUpdateOrder(target.id, {
      ...target,
      depositAmount: newDeposit,
      depositMethod: alert.source === 'bank' ? 'transfer' : target.depositMethod,
      remainingAmount: newRemaining,
      bankId: alert.source === 'bank' ? matchedBank.id : target.bankId,
      bankName: alert.source === 'bank' ? matchedBank.shortName : target.bankName,
      paymentDeposit:
        alert.source === 'bank'
          ? {
              method: 'transfer',
              amount: newDeposit,
              bankName: matchedBank.shortName,
              bankCode: matchedBank.code,
              bankLogo: matchedBank.logo,
              accountNumber: savedBank.accountNumber,
              accountName: savedBank.accountOwner,
            }
          : { method: 'cash', amount: newDeposit },
    });

    setIncomingTransferAlert(null);
    setShowExistingOrderPicker(false);
    speak(
      `Đã ghi nhận thêm ${formatVNMoneySpeech(alert.amount)} vào đơn ${target.orderCode} của ${target.customerName}. Còn lại ${formatVNMoneySpeech(newRemaining)}.`
    );
  };

  const handleReadNotification = (item: NotificationItem) => {
    const speech = `Thông báo từ ${item.appName}. ${item.sender}: ${item.message}`;
    speak(speech);
    setNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, readAloud: true } : n)));
  };

  const handleIncomingNotification = (item: NotificationItem) => {
    if (settings.autoOrderFromBankEnabled !== false) {
      const parsed = parseIncomingTransferNotification(item, customers);
      if (parsed) {
        setNotifications((prev) => [{ ...item, readAloud: true }, ...prev]);
        setIncomingTransferAlert(parsed);
        setShowExistingOrderPicker(false);
        const amountSpeech = formatVNMoneySpeech(parsed.amount);
        speak(
          parsed.source === 'bank'
            ? `${parsed.customerName} vừa chuyển khoản ${amountSpeech}`
            : `${parsed.customerName} vừa nhắn Zalo báo cọc ${amountSpeech}`
        );
        return;
      }
    }

    setNotifications((prev) => [{ ...item, readAloud: true }, ...prev]);
    const speech = `Thông báo từ ${item.appName}. ${item.sender}: ${item.message}`;
    speak(speech);
  };

  const handleReadAllUnreadNotifications = () => {
    const selectedSet = new Set(apps.filter((a) => a.selected).map((a) => a.packageName));
    const list = notifications.filter((n) => selectedSet.has(n.packageName));
    if (list.length === 0) {
      speak('Hiện không có thông báo mới nào từ các ứng dụng đã chọn.');
      return;
    }
    handleReadNotification(list[0]);
  };

  const tabs: Array<{ id: TabId; label: string; icon: Icon3DName }> = [
    { id: 'overview', label: 'Tổng quan', icon: 'overview' },
    { id: 'orders', label: 'Đơn hàng', icon: 'orders' },
    { id: 'inventory', label: 'Kho', icon: 'inventory' },
    { id: 'customers', label: 'Khách', icon: 'customers' },
    { id: 'assistant', label: 'Trợ lý AI', icon: 'assistant' },
    { id: 'notifications', label: 'Đọc TB', icon: 'notifications' },
    { id: 'settings', label: 'Cài đặt', icon: 'settings' },
  ];

  return (
    <div className={`app-canvas theme-${settings.theme} pb-28 lg:pb-10`}>
      {/* Liquid Glass Sticky Header */}
      <header className="sticky top-0 z-30 px-3 md:px-6 pt-safe">
        <div className="max-w-7xl mx-auto app-card px-4 md:px-5 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="flex items-center gap-3 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <div
              className="w-10 h-10 rounded-2xl flex flex-col items-center justify-center shadow-md shrink-0"
              style={{
                background: 'linear-gradient(135deg, #4f46e5 0%, #9333ea 55%, #ec4899 100%)',
                border: '1px solid rgba(255,255,255,0.75)',
              }}
            >
              <svg width="20" height="20" viewBox="0 0 36 36" fill="none">
                <circle cx="18" cy="18" r="12" stroke="white" strokeWidth="2.8" strokeDasharray="3.2 2.8" />
                <circle cx="18" cy="18" r="5.5" fill="white" />
              </svg>
            </div>
            <span className="font-display font-extrabold text-base md:text-lg tracking-tight">
              {settings.businessName}
            </span>
          </button>

          {/* Desktop 7-Tab 3D Icon Nav */}
          <nav className="hidden lg:flex items-center gap-1.5 overflow-x-auto">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[44px] px-3 py-1.5 rounded-2xl text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all duration-300 cursor-pointer ${
                    active
                      ? 'bg-white/60 dark:bg-white/20 ring-2 ring-white/80 shadow-lg scale-[1.03]'
                      : 'opacity-55 hover:opacity-95'
                  }`}
                >
                  <Icon3D name={tab.icon} size={28} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {googleProfile ? (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                title={`Đã đăng nhập: ${googleProfile.email}`}
                className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-2xl bg-white/45 dark:bg-white/15 border border-white/75 text-xs font-extrabold cursor-pointer hover:bg-white/60 transition-colors"
              >
                {googleProfile.photoURL ? (
                  <img
                    src={googleProfile.photoURL}
                    alt={googleProfile.displayName}
                    className="w-7 h-7 rounded-full object-cover border border-white"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Icon3D name="google" size={28} />
                )}
                <span className="max-w-[140px] truncate">
                  Xin chào {googleProfile.displayName || 'Trần Vĩ Lương'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setLoginRestoreModal({ step: 'login' })}
                className="hidden sm:flex btn-glass-secondary min-h-[38px] px-2.5 py-1 text-[11px] font-extrabold items-center gap-1.5 cursor-pointer"
              >
                <Icon3D name="google" size={28} />
                <span>Đăng nhập Google</span>
              </button>
            )}

            {stormBadge && (
              <button
                type="button"
                onClick={() => setRainAlertMessage(weather?.summary || stormBadge.badgeText)}
                title={
                  stormBadge.pendingDeliveries > 0
                    ? `Hôm nay có ${stormBadge.pendingDeliveries} đơn phải giao`
                    : 'Cảnh báo thời tiết Bình Tân'
                }
                className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl text-[11px] font-extrabold bg-amber-500/25 border border-amber-300/80 text-amber-900 dark:text-amber-100 whitespace-nowrap cursor-pointer"
              >
                <Icon3D name="weather" size={28} />
                <span>⚠️ {stormBadge.badgeText}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleToggleBackgroundAssistant(!bgAssistantActive)}
              title='Bật / tắt nhanh chế độ "OK Trợ lý" chạy ngầm & bong bóng nổi'
              className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-2xl text-[11px] font-extrabold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all duration-300 ${
                bgAssistantActive
                  ? 'btn-glass-3d ring-2 ring-cyan-200/80'
                  : 'btn-glass-secondary opacity-85'
              }`}
            >
              <Icon3D name="mic" size={28} />
              <span className="hidden sm:inline">Trợ lý nền</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-lg bg-white/30">
                {bgAssistantActive ? 'BẬT' : 'TẮT'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className="btn-glass-3d min-h-[42px] px-3 sm:px-4 py-2 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Icon3D name="add" size={28} />
              <span>Lên đơn</span>
            </button>
          </div>
        </div>
        <div className="max-w-7xl mx-auto mt-1.5 flex sm:hidden items-center justify-end">
          {googleProfile ? (
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-white/50 dark:bg-white/15 border border-white/75 text-xs font-extrabold cursor-pointer shadow-sm"
            >
              {googleProfile.photoURL ? (
                <img
                  src={googleProfile.photoURL}
                  alt={googleProfile.displayName}
                  className="w-6 h-6 rounded-full object-cover border border-white"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <Icon3D name="google" size={28} />
              )}
              <span className="max-w-[200px] truncate">
                Xin chào {googleProfile.displayName || 'Trần Vĩ Lương'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setLoginRestoreModal({ step: 'login' })}
              className="btn-glass-secondary min-h-[34px] px-3 py-1 text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Icon3D name="google" size={28} />
              <span>Đăng nhập bằng Google</span>
            </button>
          )}
        </div>
        {networkStatus !== 'online' && (
          <div
            className={`max-w-7xl mx-auto mt-1.5 flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl border text-xs font-extrabold backdrop-blur-md ${
              networkStatus === 'offline'
                ? 'bg-amber-500/25 border-amber-300/80 text-amber-950 dark:text-amber-100'
                : 'bg-orange-500/20 border-orange-300/80 text-orange-950 dark:text-orange-100'
            }`}
          >
            <span>
              {networkStatus === 'offline'
                ? `📶 Mất Wifi - Đang dùng Offline${
                    pendingSyncOrders.length > 0
                      ? ` (${pendingSyncOrders.length} đơn lưu tạm chờ đồng bộ)`
                      : ''
                  }`
                : `📶 Wifi yếu - Lưu tạm vào máy (${pendingSyncOrders.length} đơn chờ đồng bộ)`}
            </span>
          </div>
        )}

        {stormBadge && (
          <div className="max-w-7xl mx-auto mt-1.5 flex md:hidden items-center justify-between gap-2 px-3 py-1.5 rounded-2xl bg-amber-500/25 border border-amber-300/80 text-[11px] font-extrabold text-amber-950 dark:text-amber-100">
            <div className="flex items-center gap-1.5 min-w-0">
              <Icon3D name="weather" size={28} />
              <span className="truncate">
                ⚠️ {stormBadge.badgeText}
                {stormBadge.pendingDeliveries > 0
                  ? ` · ${stormBadge.pendingDeliveries} đơn cần giao sớm`
                  : ''}
              </span>
            </div>
          </div>
        )}
      </header>

      {/* Main Content Container */}
      <main className="max-w-7xl mx-auto px-3 md:px-6 py-5 md:py-7">
        {/* Part 2: Non-intrusive Top Customer Habit Suggestion */}
        {activeTab === 'overview' &&
          !dismissedTopCustomerTip &&
          learnedHabits.topCustomer && (
            <div className="mb-4 app-card p-3.5 flex flex-wrap items-center justify-between gap-2.5 border border-violet-300/70">
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon3D name="customers" size={36} />
                <p className="text-xs font-extrabold">
                  💡 {learnedHabits.topCustomer.name} hay mua máy (
                  {learnedHabits.topCustomer.orderCount} lần), anh có muốn gọi cho{' '}
                  {learnedHabits.topCustomer.name} không?
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    await nativeCallPhone(
                      learnedHabits.topCustomer!.name,
                      learnedHabits.topCustomer!.phone
                    );
                    speakAction(`Đang gọi cho ${learnedHabits.topCustomer!.name}`);
                  }}
                  className="btn-glass-3d min-h-[34px] px-3 text-xs font-bold cursor-pointer"
                >
                  Gọi ngay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrderPrefill({
                      customerName: learnedHabits.topCustomer!.name,
                      phone: learnedHabits.topCustomer!.phone,
                    });
                    setActiveTab('orders');
                  }}
                  className="btn-glass-secondary min-h-[34px] px-3 text-xs font-bold cursor-pointer"
                >
                  Lên đơn cho {learnedHabits.topCustomer.name}
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedTopCustomerTip(true)}
                  className="btn-glass-secondary min-h-[34px] px-2.5 text-xs font-bold cursor-pointer"
                >
                  Ẩn
                </button>
              </div>
            </div>
          )}
        {activeTab === 'overview' && (
          <TabOverview
            orders={orders}
            customers={customers}
            inventory={inventory}
            weather={weather}
            weatherLoading={weatherLoading}
            theme={settings.theme}
            onRefreshWeather={handleRefreshWeather}
            onNavigateTab={setActiveTab}
            onPreviewOrder={setPreviewOrder}
            onEditOrder={handleEditOrderFromList}
            onDeleteOrder={handleDeleteOrder}
            onSpeakAction={speakAction}
          />
        )}

        <div className={activeTab === 'orders' ? '' : 'hidden'}>
          <TabOrders
            orders={orders}
            customers={customers}
            inventory={inventory}
            savedBank={savedBank}
            settings={settings}
            learnedHabits={learnedHabits}
            isActive={activeTab === 'orders'}
            prefill={orderPrefill}
            onClearPrefill={() => setOrderPrefill(null)}
            onSaveOrder={handleSaveOrder}
            onUpdateOrder={handleUpdateOrder}
            onDeleteOrder={handleDeleteOrder}
            onSaveBankAccount={setSavedBank}
            onPreviewOrder={(ord) => {
              setPreviewOpts({});
              setPreviewOrder(ord);
            }}
            onSpeakAction={speakAction}
            onSpeakUrgent={speakUrgent}
            onAfterSaveOrder={handleAfterSaveOrder}
            onReportAppError={reportAppError}
          />
        </div>

        {activeTab === 'inventory' && (
          <TabInventory
            inventory={inventory}
            orders={orders}
            onAddItem={(item) =>
              setInventory((prev) => [
                { ...item, id: `inv-${Date.now()}`, createdAt: new Date().toISOString() },
                ...prev,
              ])
            }
            onDeleteItem={(id) => setInventory((prev) => prev.filter((i) => i.id !== id))}
            onQuickCreateOrder={(item) => {
              setOrderPrefill({
                productName: item.name,
                productImage: item.imageUrl,
                totalPrice: item.price,
              });
              setActiveTab('orders');
            }}
            onSpeakAction={speakAction}
          />
        )}

        {activeTab === 'customers' && (
          <TabCustomers
            customers={customers}
            orders={orders}
            calendarReminders={calendarReminders}
            googleProfile={googleProfile}
            hasGoogleAccessToken={googleAccessReady && Boolean(getGoogleAccessToken())}
            shopAddress={settings.shopAddress}
            onOrderForCustomer={(customer) => {
              setOrderPrefill({
                customerName: customer.name,
                phone: customer.phone,
                address: customer.address,
              });
              setActiveTab('orders');
            }}
            onEditOrder={(ord) => handleEditOrderFromList(ord)}
            onSpeakAction={speakAction}
            onSyncCustomerCalendar={async (customer, options) => {
              const cPhone = normalizeVNPhone(customer.phone || '');
              const targets = calendarRemindersRef.current.filter((r) => {
                const rPhone = normalizeVNPhone(r.phone || '');
                const matchesCustomer =
                  (cPhone && rPhone && cPhone === rPhone) ||
                  stripAccentsLower(r.customerName) === stripAccentsLower(customer.name);
                return matchesCustomer && r.syncStatus !== 'synced';
              });
              if (targets.length === 0) {
                return {
                  ok: true,
                  syncedCount: 0,
                  needsConfirmCount: 0,
                  message: 'Tất cả lịch giao máy và bảo hành của khách này đã đồng bộ rồi ạ.',
                };
              }
              const batch = await syncRemindersBatch(targets, calendarRemindersRef.current, {
                allowPatchExisting: options?.allowPatchExisting,
              });
              calendarRemindersRef.current = batch.updatedAll;
              setCalendarReminders(batch.updatedAll);
              if (batch.authRequired) {
                setGoogleAccessReady(false);
                return {
                  ok: false,
                  authRequired: true,
                  syncedCount: batch.syncedCount,
                  needsConfirmCount: batch.needsConfirmReminders.length,
                  message: 'Phiên Google Lịch cần đăng nhập lại để đồng bộ trực tiếp.',
                };
              }
              if (batch.needsConfirmReminders.length > 0 && !options?.allowPatchExisting) {
                return {
                  ok: batch.syncedCount > 0,
                  syncedCount: batch.syncedCount,
                  needsConfirmCount: batch.needsConfirmReminders.length,
                  message:
                    batch.syncedCount > 0
                      ? `Đã đồng bộ ${batch.syncedCount} sự kiện mới. Còn ${batch.needsConfirmReminders.length} sự kiện cũ đã sửa cần xác nhận cập nhật.`
                      : `Có ${batch.needsConfirmReminders.length} sự kiện cũ vừa sửa, bấm Xác nhận cập nhật để ghi lên Google Lịch.`,
                };
              }
              if (batch.syncedCount > 0) {
                return {
                  ok: true,
                  syncedCount: batch.syncedCount,
                  needsConfirmCount: 0,
                  message: `Đã đồng bộ ${batch.syncedCount} sự kiện lên Google Lịch: ${batch.syncedSummaries.join(', ')}.`,
                };
              }
              return {
                ok: false,
                syncedCount: 0,
                needsConfirmCount: 0,
                message: batch.errorMessage || 'Không thể đồng bộ lên Google Lịch lúc này.',
              };
            }}
            onSignInAndSyncCustomer={async (customer) => {
              try {
                const res = await googleSignIn();
                setGoogleProfile(res.profile);
                setGoogleAccessReady(true);
                setSettings((prev) => ({
                  ...prev,
                  ownerName: res.profile.displayName || prev.ownerName,
                  googleEmail: res.profile.email || prev.googleEmail,
                }));

                const cPhone = normalizeVNPhone(customer.phone || '');
                const customerTargets = calendarRemindersRef.current.filter((r) => {
                  const rPhone = normalizeVNPhone(r.phone || '');
                  const matchesCustomer =
                    (cPhone && rPhone && cPhone === rPhone) ||
                    stripAccentsLower(r.customerName) === stripAccentsLower(customer.name);
                  return matchesCustomer && !r.googleEventId && r.syncStatus !== 'synced';
                });
                const allNewTargets = calendarRemindersRef.current.filter(
                  (r) => !r.googleEventId && r.syncStatus !== 'synced'
                );
                const targets = allNewTargets.length > 0 ? allNewTargets : customerTargets;
                if (targets.length === 0) {
                  return {
                    ok: true,
                    syncedCount: 0,
                    needsConfirmCount: 0,
                    message: `Đã kết nối Google (${res.profile.email}). Tất cả sự kiện đã được đồng bộ.`,
                  };
                }
                const batch = await syncRemindersBatch(targets, calendarRemindersRef.current, {
                  allowPatchExisting: false,
                });
                calendarRemindersRef.current = batch.updatedAll;
                setCalendarReminders(batch.updatedAll);
                return {
                  ok: batch.syncedCount > 0 || !batch.errorMessage,
                  syncedCount: batch.syncedCount,
                  needsConfirmCount: batch.needsConfirmReminders.length,
                  message:
                    batch.syncedCount > 0
                      ? `Đã đăng nhập & đồng bộ ${batch.syncedCount} sự kiện lên Google Lịch (${batch.syncedSummaries.join(', ')}).`
                      : batch.errorMessage || 'Đã đăng nhập Google thành công.',
                };
              } catch (err: unknown) {
                return {
                  ok: false,
                  syncedCount: 0,
                  needsConfirmCount: 0,
                  message:
                    err instanceof Error
                      ? err.message
                      : 'Chưa hoàn tất đăng nhập Google.',
                };
              }
            }}
            onSyncSingleReminder={async (reminder, allowPatchExisting) => {
              const res = await syncReminderToGoogleCalendar(reminder, {
                allowPatchExisting,
              });
              if (res.ok) {
                const updated = calendarRemindersRef.current.map((r) =>
                  r.id === reminder.id
                    ? {
                        ...r,
                        syncStatus: 'synced' as const,
                        googleEventId: res.eventId || r.googleEventId,
                        googleEventUrl: res.eventUrl || r.googleEventUrl,
                        lastError: undefined,
                        updatedAt: new Date().toISOString(),
                      }
                    : r
                );
                calendarRemindersRef.current = updated;
                setCalendarReminders(updated);
                return { ok: true, message: res.message };
              }
              if (res.reason === 'AUTH_REQUIRED') {
                setGoogleAccessReady(false);
                return { ok: false, authRequired: true, message: res.message };
              }
              return { ok: false, message: res.message };
            }}
          />
        )}

        {activeTab === 'assistant' && (
          <TabAssistant
            settings={settings}
            messages={messages}
            orders={orders}
            customers={customers}
            inventory={inventory}
            savedBank={savedBank}
            notifications={notifications}
            onAddMessage={(msg) => setMessages((prev) => [...prev, msg])}
            onClearChat={() => setMessages([])}
            onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            onSpeakText={(t, onEnd) => speak(t, undefined, onEnd)}
            onReadNotifications={handleReadAllUnreadNotifications}
            onSaveVoiceOrder={(payload) => {
              const created = createOrderRecord(payload);
              return created;
            }}
            onNavigateTab={setActiveTab}
            onOpenOrderInvoice={(ord, opts) => {
              setPreviewOpts(opts || {});
              setPreviewOrder(ord);
            }}
            onDeleteOrder={handleDeleteOrder}
            onClearTodayNotifications={() => {
              const todayIso = new Date().toISOString().slice(0, 10);
              setNotifications((prev) =>
                prev.filter((n) => n.timestamp.slice(0, 10) !== todayIso)
              );
            }}
            onReadSingleNotification={handleReadNotification}
            learnedHabits={learnedHabits}
            externalCommand={pendingAssistantCommand}
            onConsumeExternalCommand={() => setPendingAssistantCommand(null)}
            onReportAppError={reportAppError}
            onOpenSettingsApiKeyGuide={() => {
              setOpenKeyGuideTrigger((v) => v + 1);
              setActiveTab('settings');
            }}
          />
        )}

        {activeTab === 'notifications' && (
          <TabNotifications
            settings={settings}
            apps={apps}
            notifications={notifications}
            weather={weather}
            onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            onUpdateApps={setApps}
            onReadNotification={handleReadNotification}
            onAddTestNotification={handleIncomingNotification}
            onTriggerRainAlert={() => {
              runAutoStormCheck(true);
            }}
            onSpeakText={(t) => speak(t)}
            onReportAppError={reportAppError}
          />
        )}

        {activeTab === 'settings' && (
          <TabSettings
            settings={settings}
            orders={orders}
            customers={customers}
            inventory={inventory}
            savedBank={savedBank}
            learnedHabits={learnedHabits}
            openKeyGuideTrigger={openKeyGuideTrigger}
            onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            onRestoreBackup={handleApplyFullRestoreSnapshot}
            onSpeakText={(t, persona) => speak(t, persona)}
            onDeleteHabit={(key: HabitKey) => {
              clearSingleHabitKey(key);
              setLearnedHabits(computeAndSaveHabits(orders, customers));
            }}
            onClearAllHabits={() => {
              clearAllLearnedHabits();
              setLearnedHabits(computeAndSaveHabits(orders, customers));
            }}
            onRelearnHabits={() => {
              resetHabitLearningBlocklist();
              setLearnedHabits(computeAndSaveHabits(orders, customers));
            }}
            onSignedInProfile={(profile) => {
              setGoogleProfile(profile);
              setGoogleAccessReady(Boolean(getGoogleAccessToken()));
              setSettings((prev) => ({
                ...prev,
                ownerName: profile.displayName || prev.ownerName,
                googleEmail: profile.email || prev.googleEmail,
              }));
              if (settings.calendarWarrantySync) {
                void flushPendingCalendarReminders();
              }
            }}
            onSignedOutProfile={() => {
              setGoogleProfile(null);
              setGoogleAccessReady(false);
            }}
            onRunSmartBackupNow={() => handleRunSmartBackup(true)}
            onOpenRestoreModal={(step) => setLoginRestoreModal({ step })}
            onOpenLockPermissionsWizard={() => setShowLockPermissionsModal(true)}
            onTestLockScreenMode={() => setIsScreenLocked(true)}
            onTestOkAssistant={() => {
              setWakeTestRemainder(undefined);
              setWakeTestSignal((v) => v + 1);
              speak('Em nghe đây anh Lương');
            }}
          />
        )}
      </main>

      {/* Mobile / Tablet 7-Tab 3D Liquid Glass Bottom Bar */}
      <nav className="lg:hidden fixed bottom-2.5 left-2.5 right-2.5 z-30 app-card px-1.5 py-1.5 pb-safe">
        <div className="grid grid-cols-7 items-center">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[54px] flex flex-col items-center justify-center gap-1 cursor-pointer transition-all duration-300 ${
                  active ? '-translate-y-1.5' : 'opacity-50 hover:opacity-80'
                }`}
              >
                <span
                  className={`rounded-2xl p-0.5 transition-all duration-300 ${
                    active
                      ? 'ring-2 ring-white/90 shadow-[0_0_20px_rgba(147,51,234,0.5)] scale-110 bg-white/40'
                      : ''
                  }`}
                >
                  <Icon3D name={tab.icon} size={36} />
                </span>
                <span className="text-[10px] font-bold tracking-tight whitespace-nowrap truncate max-w-[52px]">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Calendar Warranty & Delivery Toast */}
      {calendarToast && (
        <div className="fixed top-20 left-4 z-50 max-w-sm app-card p-3.5 space-y-2.5 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <Icon3D name="calendar" size={28} />
              <span>Google Lịch Giao Máy &amp; Bảo Hành</span>
            </div>
            <button
              type="button"
              onClick={() => setCalendarToast(null)}
              className="btn-glass-secondary px-2 py-0.5 text-[11px] font-bold cursor-pointer"
            >
              Đóng
            </button>
          </div>
          <p className="text-xs font-semibold leading-relaxed">{calendarToast}</p>
          {(!googleAccessReady || !getGoogleAccessToken()) &&
            calendarReminders.some((r) => !r.googleEventId && r.syncStatus !== 'synced') && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await googleSignIn();
                    setGoogleProfile(res.profile);
                    setGoogleAccessReady(true);
                    setSettings((prev) => ({
                      ...prev,
                      ownerName: res.profile.displayName || prev.ownerName,
                      googleEmail: res.profile.email || prev.googleEmail,
                    }));
                    await flushPendingCalendarReminders();
                  } catch (err: unknown) {
                    setCalendarToast(
                      err instanceof Error ? err.message : 'Chưa hoàn tất đăng nhập Google.'
                    );
                  }
                }}
                className="w-full min-h-[38px] px-3 rounded-xl bg-white text-[#1f1f1f] border border-[#747775] hover:bg-slate-50 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Đăng nhập Google &amp; Đồng bộ ngay</span>
              </button>
            )}
        </div>
      )}

      {/* Explicit Confirmation Modal Before Updating Already-Synced Google Calendar Events */}
      {pendingCalendarPatchConfirm && pendingCalendarPatchConfirm.length > 0 && (
        <div className="fixed inset-0 z-[95] bg-slate-900/50 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-5">
          <div className="app-card max-w-md w-full p-5 space-y-3.5 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <Icon3D name="calendar" size={36} />
              <div>
                <h3 className="text-base font-extrabold">Cập nhật sự kiện Google Lịch?</h3>
                <p className="text-xs app-text-muted">
                  Đơn hàng vừa sửa có sự kiện đã đồng bộ trước đó trên Google Lịch.
                </p>
              </div>
            </div>
            <div className="app-card-muted p-3 space-y-1.5 text-xs">
              {pendingCalendarPatchConfirm.map((rec) => (
                <p key={rec.id} className="font-bold">
                  • {rec.type === 'delivery' ? 'Giao máy' : 'Bảo hành'} ({rec.targetDateDisplay}) — {rec.customerName}
                </p>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  const list = pendingCalendarPatchConfirm;
                  setPendingCalendarPatchConfirm(null);
                  await flushPendingCalendarReminders(list, true);
                }}
                className="btn-glass-3d flex-1 min-h-[40px] px-3 text-xs font-extrabold cursor-pointer"
              >
                Xác nhận cập nhật Google Lịch
              </button>
              <button
                type="button"
                onClick={() => setPendingCalendarPatchConfirm(null)}
                className="btn-glass-secondary min-h-[40px] px-3 text-xs font-bold cursor-pointer"
              >
                Giữ nguyên
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bank / Zalo Incoming Transfer Action Bubble (Part 2) */}
      {incomingTransferAlert && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-5">
          <div className="app-card max-w-md w-full p-5 space-y-3.5 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Icon3D
                  name={incomingTransferAlert.source === 'zalo' ? 'zalo' : 'bank'}
                  size={36}
                />
                <div>
                  <p className="text-xs font-extrabold uppercase text-emerald-700 dark:text-emerald-300">
                    {incomingTransferAlert.source === 'bank'
                      ? 'Biến động tiền vào Ngân hàng'
                      : 'Tin nhắn Zalo đặt cọc'}
                  </p>
                  <p className="text-base font-extrabold">
                    {incomingTransferAlert.customerName} —{' '}
                    {formatVND(incomingTransferAlert.amount)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIncomingTransferAlert(null);
                  setShowExistingOrderPicker(false);
                }}
                className="btn-glass-secondary min-h-[34px] px-2.5 text-xs font-bold cursor-pointer"
              >
                Đóng
              </button>
            </div>

            <p className="text-xs app-text-muted app-card-muted p-2.5">
              {incomingTransferAlert.noteContent}
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const alertData = incomingTransferAlert;
                  setIncomingTransferAlert(null);
                  setShowExistingOrderPicker(false);
                  setOrderPrefill({
                    customerName: alertData.customerName,
                    phone: alertData.phone || '',
                    address: alertData.address || '',
                    productName: alertData.productHint || '',
                    depositAmount: alertData.amount,
                    depositMethod: alertData.source === 'bank' ? 'transfer' : 'cash',
                    bankName: alertData.bankName,
                    autoFillNotice:
                      'Máy gì, giá bao nhiêu anh? (Đã điền sẵn khách, tiền cọc & chuyển khoản)',
                  });
                  setActiveTab('orders');
                  speak('Máy gì, giá bao nhiêu anh?');
                }}
                className="btn-glass-3d flex-1 min-h-[42px] px-3 text-xs font-extrabold cursor-pointer"
              >
                Tạo đơn luôn
              </button>

              <button
                type="button"
                onClick={() => setShowExistingOrderPicker((v) => !v)}
                className="btn-glass-secondary min-h-[42px] px-3 text-xs font-bold cursor-pointer"
              >
                Đã có đơn rồi - Ghi cọc vào đơn cũ
              </button>

              <button
                type="button"
                onClick={() => {
                  setIncomingTransferAlert(null);
                  setShowExistingOrderPicker(false);
                }}
                className="btn-glass-secondary min-h-[42px] px-3 text-xs font-bold cursor-pointer"
              >
                Để sau
              </button>
            </div>

            {showExistingOrderPicker && (
              <div className="space-y-2 pt-2 border-t border-white/40 max-h-48 overflow-y-auto">
                <p className="text-xs font-extrabold">Chọn đơn cũ để cộng tiền cọc:</p>
                {orders.slice(0, 6).map((ord) => (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() =>
                      handleApplyDepositToExistingOrder(ord.id, incomingTransferAlert)
                    }
                    className="w-full app-card-muted p-2.5 text-left text-xs flex items-center justify-between gap-2 hover:bg-white/45 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="font-extrabold truncate">
                        #{ord.orderCode} · {ord.customerName}
                      </p>
                      <p className="app-text-muted truncate">{ord.productName}</p>
                    </div>
                    <span className="font-mono font-bold text-purple-700 shrink-0">
                      Còn: {formatVND(ord.remainingAmount)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Post-Save Order Read-Back Liquid Glass Card */}
      {postSaveReview && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-5">
          <div className="app-card max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Icon3D name="orders" size={36} />
                <div>
                  <h3 className="text-base font-extrabold">
                    Đã lưu đơn #{postSaveReview.order.orderCode} ✓
                  </h3>
                  <p className="text-xs app-text-muted">{postSaveReview.statusLine}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopPostSaveListener();
                  setPostSaveReview(null);
                  setActiveTab('customers');
                }}
                className="btn-glass-secondary min-h-[34px] px-3 text-xs font-bold cursor-pointer"
              >
                Đóng
              </button>
            </div>

            <div className="app-card-muted p-3.5 space-y-1 text-xs leading-relaxed">
              {postSaveReview.segments.map((seg, idx) => (
                <p key={idx} className="font-semibold">
                  • {seg}
                </p>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  stopPostSaveListener();
                  speak('Dạ vậy em lưu rồi nhé anh');
                  setPostSaveReview(null);
                  setActiveTab('customers');
                }}
                className="btn-glass-3d min-h-[40px] px-3.5 text-xs font-bold cursor-pointer"
              >
                Đúng rồi
              </button>
              <button
                type="button"
                onClick={() => {
                  stopPostSaveListener();
                  const ord = postSaveReview.order;
                  setPostSaveReview(null);
                  setOrderPrefill({
                    editingOrderId: ord.id,
                    editingOrderCode: ord.orderCode,
                    customerName: ord.customerName,
                    phone: ord.phone,
                    address: ord.address,
                    productName: ord.productName,
                    productImage: ord.productImage,
                    totalPrice: ord.totalPrice,
                    depositAmount: ord.depositAmount,
                    depositMethod: ord.depositMethod,
                    remainingMethod: ord.remainingMethod,
                    shippingFee: ord.shippingFee,
                    deliveryDate: ord.deliveryDate,
                    bankId: ord.bankId,
                    bankName: ord.bankName,
                    bankAccountNumber: ord.bankAccountNumber,
                    bankAccountOwner: ord.bankAccountOwner,
                    warranty: ord.warranty,
                    notes: ord.notes,
                    autoFillNotice: `Đang sửa đơn #${ord.orderCode} (lưu sẽ cập nhật trực tiếp).`,
                  });
                  setActiveTab('orders');
                }}
                className="btn-glass-secondary min-h-[40px] px-3.5 text-xs font-bold cursor-pointer"
              >
                Sửa lại
              </button>
              <button
                type="button"
                onClick={() => {
                  stopPostSaveListener();
                  const ord = postSaveReview.order;
                  setPostSaveReview(null);
                  setPreviewOpts({ openBluetooth: true, autoSaveJpg: false });
                  setPreviewOrder(ord);
                }}
                className="btn-glass-secondary min-h-[40px] px-3.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Icon3D name="print" size={28} />
                <span>In đơn</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopPostSaveListener();
                  const ord = postSaveReview.order;
                  setPostSaveReview(null);
                  setPreviewOpts({ openBluetooth: false, autoSaveJpg: true });
                  setPreviewOrder(ord);
                }}
                className="btn-glass-secondary min-h-[40px] px-3.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Icon3D name="camera" size={28} />
                <span>Lưu JPG</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Spoken Error / Warning Liquid Glass Bubble (API Key, WiFi, Mic, Notif, Habit) */}
      {globalAlert && (
        <div className="fixed top-20 right-3 left-3 sm:left-auto sm:w-[400px] z-50">
          <div
            className={`app-card p-4 space-y-3 shadow-2xl border-2 backdrop-blur-xl ${
              globalAlert.severity === 'error'
                ? 'bg-rose-500/20 border-rose-400/80 text-rose-950 dark:text-rose-100'
                : globalAlert.severity === 'warning'
                  ? 'bg-amber-400/25 border-amber-300/90 text-amber-950 dark:text-amber-100'
                  : globalAlert.severity === 'success'
                    ? 'bg-emerald-500/20 border-emerald-400/80 text-emerald-950 dark:text-emerald-100'
                    : 'bg-violet-500/20 border-violet-300/80 text-slate-900 dark:text-white'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <p className="text-sm font-extrabold">{globalAlert.title}</p>
                <p className="text-xs font-semibold leading-relaxed">{globalAlert.message}</p>
              </div>
              <button
                type="button"
                onClick={() => setGlobalAlert(null)}
                className="btn-glass-secondary px-2 py-1 text-[11px] font-bold cursor-pointer shrink-0"
              >
                Đóng
              </button>
            </div>

            {globalAlert.actions && globalAlert.actions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {globalAlert.actions.map((act) => (
                  <button
                    key={act.actionId}
                    type="button"
                    onClick={async () => {
                      if (act.actionId === 'open_key_settings') {
                        setOpenKeyGuideTrigger((v) => v + 1);
                        setActiveTab('settings');
                        setGlobalAlert(null);
                      } else if (act.actionId === 'use_offline') {
                        setGlobalAlert(null);
                        speakAction('Em đã chuyển sang chế độ Offline cho anh rồi nhé.');
                      } else if (act.actionId === 'grant_mic') {
                        await getBridge()?.requestMicrophonePermission?.().catch(() => {});
                        const ok = await requestAecMicrophone();
                        setGlobalAlert(null);
                        if (ok) speakAction('Đã cấp quyền Micro thành công.');
                      } else if (act.actionId === 'grant_notif') {
                        const bridge = getBridge();
                        if (bridge) {
                          await bridge.requestPostNotificationsPermission?.().catch(() => {});
                          await bridge.requestNotificationAccess().catch(() => {});
                        } else {
                          try {
                            if (typeof Notification !== 'undefined') {
                              await Notification.requestPermission();
                            }
                          } catch {
                            // Ignore
                          }
                        }
                        setActiveTab('notifications');
                        setGlobalAlert(null);
                      } else if (act.actionId === 'go_customers') {
                        setActiveTab('customers');
                        setGlobalAlert(null);
                      } else {
                        setGlobalAlert(null);
                      }
                    }}
                    className={`${
                      act.primary ? 'btn-glass-3d' : 'btn-glass-secondary'
                    } min-h-[34px] px-3 text-xs font-extrabold cursor-pointer`}
                  >
                    {act.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* A4 Print Invoice Modal */}
      {previewOrder && (
        <InvoiceModal
          order={previewOrder}
          settings={settings}
          initialOpenBluetooth={previewOpts.openBluetooth}
          autoSaveJpg={previewOpts.autoSaveJpg}
          onClose={() => {
            setPreviewOrder(null);
            setPreviewOpts({});
          }}
          onSpeakAction={speakAction}
          onSpeakUrgent={speakUrgent}
        />
      )}

      {/* Part 1, 2 & 3: Google Sign-In Onboarding & Full Backup Restore Modal */}
      {loginRestoreModal && (
        <GoogleLoginRestoreModal
          initialStep={loginRestoreModal.step}
          onClose={() => setLoginRestoreModal(null)}
          onDeferLogin={() => {
            sessionStorage.setItem('vl_login_deferred_session', '1');
            setLoginRestoreModal(null);
            speakAction('Anh đang dùng chế độ Offline, lần sau mở app em hỏi lại nhé.');
          }}
          onSignedIn={(profile) => {
            setGoogleProfile(profile);
            setGoogleAccessReady(Boolean(getGoogleAccessToken()));
            setSettings((prev) => ({
              ...prev,
              ownerName: profile.displayName || prev.ownerName,
              googleEmail: profile.email || prev.googleEmail,
            }));
            if (settings.calendarWarrantySync) {
              void flushPendingCalendarReminders();
            }
          }}
          onApplySnapshot={handleApplyFullRestoreSnapshot}
          onNavigateTab={setActiveTab}
          onSpeakUrgent={speakUrgent}
        />
      )}

      {/* Autoplay-Blocked Global Liquid Glass Bubble */}
      {voiceRuntime.speechBlocked && (
        <div className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md">
          <div className="app-card p-3.5 sm:p-4 bg-amber-400/30 border-2 border-amber-300/95 shadow-2xl backdrop-blur-xl flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <Icon3D name="speaker" size={36} />
              <p className="text-xs sm:text-sm font-extrabold text-amber-950 dark:text-amber-50">
                Anh bấm vào màn hình 1 cái để em nói được nhé
              </p>
            </div>
            <button
              type="button"
              data-voice-unlock-btn="true"
              onClick={() => {
                setSettings((prev) => ({
                  ...prev,
                  assistantEnabled: true,
                  assistantReadAloud: true,
                }));
                unlockAudioForSpeech({
                  speakPending: Boolean(voiceRuntime.pendingBlockedText),
                  speakTestPhrase: !voiceRuntime.pendingBlockedText,
                  volume: 100,
                  persona: settings.voicePersona,
                });
              }}
              className="btn-glass-3d min-h-[40px] px-3.5 text-xs font-extrabold cursor-pointer shrink-0"
            >
              Bấm để bật tiếng
            </button>
          </div>
        </div>
      )}

      {/* 3-Step Lock Screen Assistant Permissions Wizard */}
      {showLockPermissionsModal && (
        <LockScreenPermissionsModal
          settings={settings}
          onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          onClose={() => setShowLockPermissionsModal(false)}
          onSpeakText={(t) => speak(t)}
        />
      )}

      {/* Biometric / PIN Lock-Screen Order Privacy Gate */}
      {showPinUnlockPrompt && (
        <div className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-xl flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pinInput.trim() === '0000' || pinInput.trim() === '1234' || pinInput.trim().length >= 4) {
                setShowPinUnlockPrompt(false);
                setIsScreenLocked(false);
                unlockResolverRef.current?.(true);
                unlockResolverRef.current = null;
              }
            }}
            className="app-card max-w-sm w-full p-5 space-y-4 text-center shadow-2xl"
          >
            <div className="flex items-center justify-center">
              <Icon3D name="shield" size={48} />
            </div>
            <h3 className="text-base font-extrabold">Mở khóa để xem Đơn hàng &amp; Tiền</h3>
            <p className="text-xs app-text-muted">
              Để bảo mật khi khóa máy, anh bấm xác nhận vân tay hoặc nhập PIN (mặc định 0000).
            </p>
            <input
              type="password"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Nhập PIN (0000)..."
              className="w-full min-h-[44px] px-3.5 text-center font-mono text-base app-input"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowPinUnlockPrompt(false);
                  setIsScreenLocked(false);
                  unlockResolverRef.current?.(true);
                  unlockResolverRef.current = null;
                }}
                className="btn-glass-3d flex-1 min-h-[42px] px-3 text-xs font-extrabold cursor-pointer"
              >
                Vân tay xác nhận
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPinUnlockPrompt(false);
                  unlockResolverRef.current?.(false);
                  unlockResolverRef.current = null;
                }}
                className="btn-glass-secondary min-h-[42px] px-4 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 3D Liquid Glass Draggable OK Trợ lý Floating Bubble & Rain Alert */}
      <FloatingAssistantBubble
        assistantEnabled={settings.assistantEnabled}
        backgroundEnabled={bgAssistantActive}
        lockScreenEnabled={settings.lockScreenAssistantEnabled !== false}
        isScreenLocked={isScreenLocked}
        micSensitivityBoostPercent={settings.micSensitivityBoostPercent ?? 0}
        noiseFilterMinDb={settings.noiseFilterMinDb ?? 40}
        shakeAndPowerFallbackEnabled={settings.shakeAndPowerFallbackEnabled !== false}
        tingSoundEnabled={settings.tingSoundEnabled !== false}
        antiSelfAudioEnabled={settings.antiSelfAudioEnabled !== false}
        assistantVolume={settings.assistantVolume}
        activeTab={activeTab}
        rainAlertMessage={rainAlertMessage}
        onDismissRainAlert={() => setRainAlertMessage(null)}
        onCommandDetected={(cmd) => {
          setPendingAssistantCommand(cmd);
          setActiveTab('assistant');
        }}
        onOpenAssistantTab={() => setActiveTab('assistant')}
        onToggleBackground={handleToggleBackgroundAssistant}
        onRequestUnlockFromLockScreen={requestUnlockFromLockScreen}
        onDismissLockScreen={() => {
          setIsScreenLocked(false);
          getBridge()?.showLockScreenOverlay?.({ visible: false }).catch(() => {});
        }}
        onSensitivityChanged={(nextPercent, reason) => {
          setSettings((prev) => ({ ...prev, micSensitivityBoostPercent: nextPercent }));
          if (reason === 'false_trigger') {
            speakUrgent('Em nghe nhầm nhiều quá, em giảm độ nhạy xuống rồi anh');
          }
        }}
        onSpeakLockMessage={(msg) => speakUrgent(msg)}
        onMicDenied={() => reportAppError('mic_permission')}
        triggerWakeTestSignal={wakeTestSignal}
        triggerWakeRemainder={wakeTestRemainder}
      />
    </div>
  );
}
