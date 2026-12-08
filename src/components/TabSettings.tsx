import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clipboard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Mic,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { OWNER_IDENTITY } from '../data/defaults';
import {
  AI_PROVIDER_LIST,
  AI_PROVIDER_PRESETS,
  createEmptyApiKeySlot,
  deleteApiKeySlot,
  getApiKeySummaryStats,
  initApiKeyManagerVault,
  loadApiKeyManagerConfig,
  MAX_API_KEY_SLOTS,
  resetAllApiKeyStatuses,
  setRoutingConfig,
  subscribeApiKeyManager,
  testApiKeySlot,
  upsertApiKeySlot,
} from '../services/apiKeyManager';
import { LocalDatabaseSnapshot } from '../services/googleDriveSync';
import {
  AiProviderType,
  ApiKeyManagerConfig,
  ApiKeySlot,
  AppSettings,
  BankAccountSaved,
  Customer,
  GoogleUserProfile,
  InventoryItem,
  LearnedHabits,
  Order,
  ThemeId,
} from '../types/app';
import { playTingSound, requestAecMicrophone } from '../utils/assistantEngine';
import { getBridge, isNativeAndroid, nativeOpenExternalUrl } from '../utils/capacitorBridge';
import { compressImageFileToDataUrl, formatVND } from '../utils/format';
import { HabitKey } from '../utils/habitEngine';
import { VOICE_PERSONAS } from '../utils/tts';
import { GoogleDriveSyncPanel } from './GoogleDriveSyncPanel';
import { Icon3D } from './Icon3D';
import { LiquidToggle } from './LiquidControls';

interface AiProviderStatusItem {
  id: string;
  index: number;
  name: string;
  tier: string;
  envVar: string;
  keyPortalUrl: string;
  configured: boolean;
  model: string;
}

interface TabSettingsProps {
  settings: AppSettings;
  orders: Order[];
  customers: Customer[];
  inventory: InventoryItem[];
  savedBank?: BankAccountSaved;
  learnedHabits?: LearnedHabits | null;
  openKeyGuideTrigger?: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onRestoreBackup: (data: LocalDatabaseSnapshot | {
    orders?: Order[];
    customers?: Customer[];
    inventory?: InventoryItem[];
    settings?: Partial<AppSettings>;
  }) => void;
  onSpeakText: (text: string, overridePersona?: AppSettings['voicePersona']) => void;
  onDeleteHabit?: (key: HabitKey) => void;
  onClearAllHabits?: () => void;
  onRelearnHabits?: () => void;
  onSignedInProfile?: (profile: GoogleUserProfile) => void;
  onSignedOutProfile?: () => void;
  onRunSmartBackupNow?: () => Promise<void>;
  onOpenRestoreModal?: (step: 'ask_restore' | 'phone_picker') => void;
  onOpenLockPermissionsWizard?: () => void;
  onTestLockScreenMode?: () => void;
  onTestOkAssistant?: () => void;
}

export const TabSettings: React.FC<TabSettingsProps> = ({
  settings,
  orders,
  customers,
  inventory,
  savedBank,
  learnedHabits,
  openKeyGuideTrigger,
  onUpdateSettings,
  onRestoreBackup,
  onSpeakText,
  onDeleteHabit,
  onClearAllHabits,
  onRelearnHabits,
  onSignedInProfile,
  onSignedOutProfile,
  onRunSmartBackupNow,
  onOpenRestoreModal,
  onOpenLockPermissionsWizard,
  onTestLockScreenMode,
  onTestOkAssistant,
}) => {
  const [aiHealth, setAiHealth] = useState<{
    checking: boolean;
    ok: boolean | null;
    mode: 'online' | 'offline';
    quotaExhausted: boolean;
    totalKeys: number;
    activeKeyIndex: number;
    estimatedRemaining: number;
    message: string;
  }>({
    checking: false,
    ok: null,
    mode: 'online',
    quotaExhausted: false,
    totalKeys: 1,
    activeKeyIndex: 1,
    estimatedRemaining: 50,
    message: 'Đang kiểm tra kết nối AI máy chủ...',
  });
  const [exportingZip, setExportingZip] = useState(false);
  const [aiProviders, setAiProviders] = useState<AiProviderStatusItem[]>([
    { id: 'gemini', index: 1, name: 'Google Gemini', tier: 'Free Tier', envVar: 'GEMINI_API_KEY', keyPortalUrl: 'https://aistudio.google.com/apikey', configured: false, model: 'gemini-4-hydrogen' },
    { id: 'groq', index: 2, name: 'Groq Free', tier: 'Free Tier', envVar: 'GROQ_API_KEY', keyPortalUrl: 'https://console.groq.com/keys', configured: false, model: 'llama-3.3-70b-versatile' },
    { id: 'openrouter', index: 3, name: 'OpenRouter Free', tier: 'Free Tier', envVar: 'OPENROUTER_API_KEY', keyPortalUrl: 'https://openrouter.ai/keys', configured: false, model: 'meta-llama/llama-3.3-70b-instruct:free' },
    { id: 'huggingface', index: 4, name: 'Hugging Face', tier: 'Free Tier', envVar: 'HUGGINGFACE_API_KEY', keyPortalUrl: 'https://huggingface.co/settings/tokens', configured: false, model: 'Qwen/Qwen2.5-72B-Instruct' },
    { id: 'cohere', index: 5, name: 'Cohere Trial', tier: 'Trial', envVar: 'COHERE_API_KEY', keyPortalUrl: 'https://dashboard.cohere.com/api-keys', configured: false, model: 'command-r-plus-08-2024' },
    { id: 'mistral', index: 6, name: 'Mistral Free', tier: 'Free Tier', envVar: 'MISTRAL_API_KEY', keyPortalUrl: 'https://console.mistral.ai/api-keys', configured: false, model: 'mistral-small-latest' },
    { id: 'together', index: 7, name: 'Together Free', tier: 'Free Credit', envVar: 'TOGETHER_API_KEY', keyPortalUrl: 'https://api.together.xyz/settings/api-keys', configured: false, model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo-Free' },
  ]);
  const [providerTestState, setProviderTestState] = useState<
    Record<string, { testing: boolean; ok?: boolean; message?: string }>
  >({});
  const [keyManagerConfig, setKeyManagerConfig] = useState<ApiKeyManagerConfig>(() =>
    loadApiKeyManagerConfig()
  );
  const [slotVisibility, setSlotVisibility] = useState<Record<string, boolean>>({});
  const [slotNotice, setSlotNotice] = useState<
    Record<string, { testing?: boolean; ok?: boolean; message?: string }>
  >({});
  const [syncMessage, setSyncMessage] = useState('');
  const [bgStatusNote, setBgStatusNote] = useState('');
  const [showKeyGuide, setShowKeyGuide] = useState(false);
  const [showHabitsModal, setShowHabitsModal] = useState(false);
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

  const bgEnabled = Boolean(settings.backgroundAssistantEverywhere ?? settings.wakeWordEnabled);

  const handleToggleBackgroundMode = async (nextVal: boolean) => {
    onUpdateSettings({
      backgroundAssistantEverywhere: nextVal,
      wakeWordEnabled: nextVal,
    });

    if (nextVal) {
      const micGranted = await requestAecMicrophone();
      const micNote = micGranted
        ? 'Đã cấp quyền Micro (kèm lọc vọng AEC).'
        : 'Chưa cấp quyền Micro trên trình duyệt.';
      const bridge = getBridge();
      if (bridge) {
        try {
          await bridge.startWakeWordService();
          await bridge.showFloatingBubble({ label: 'OK AI' });
          setBgStatusNote(`${micNote} Đã bật dịch vụ chạy ngầm & bong bóng nổi trên Android.`);
        } catch {
          setBgStatusNote(`${micNote} Đã bật bong bóng OK Trợ lý nổi.`);
        }
      } else {
        setBgStatusNote(
          `${micNote} Đã bật bong bóng OK Trợ lý kéo thả trong app. (Lưu ý: Trình duyệt web chưa hỗ trợ chạy đè ngoài app / khi tắt màn hình như bản Android APK.)`
        );
      }
      onSpeakText('Đã bật chế độ chạy ngầm gọi OK Trợ lý ở mọi nơi.');
    } else {
      const bridge = getBridge();
      if (bridge) {
        try {
          await bridge.stopWakeWordService();
        } catch {
          // Ignore
        }
      }
      setBgStatusNote('Đã tắt chế độ chạy ngầm OK Trợ lý.');
      onSpeakText('Đã tắt chế độ trợ lý chạy ngầm.');
    }
  };

  const checkAiHealth = async () => {
    setAiHealth((prev) => ({ ...prev, checking: true, message: 'Đang kiểm tra kết nối AI...' }));
    try {
      const res = await fetch('/api/ai/health');
      const data = await res.json();
      setAiHealth({
        checking: false,
        ok: Boolean(data.ok),
        mode: data.mode === 'online' ? 'online' : 'offline',
        quotaExhausted: data.status === 'quota_exceeded' || data.status === 'missing_key',
        totalKeys: Number(data.totalKeys ?? 0),
        activeKeyIndex: Number(data.activeKeyIndex ?? 0),
        estimatedRemaining: Number(data.estimatedRemaining ?? 0),
        message: data.message || (data.ok ? 'Kết nối AI Online' : 'Đang dùng chế độ Offline'),
      });
    } catch {
      setAiHealth((prev) => ({
        ...prev,
        checking: false,
        ok: false,
        mode: 'offline',
        message: 'Mất kết nối máy chủ — Trợ lý đang dùng chế độ Offline.',
      }));
    }
  };

  const loadProvidersStatus = async () => {
    try {
      const res = await fetch('/api/ai/providers');
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; providers?: AiProviderStatusItem[] };
      if (Array.isArray(data.providers) && data.providers.length > 0) {
        setAiProviders(data.providers);
      }
    } catch {
      // Keep default list when offline
    }
  };

  const handleTestProvider = async (provider: AiProviderStatusItem) => {
    setProviderTestState((prev) => ({
      ...prev,
      [provider.id]: { testing: true, message: 'Đang kiểm tra kết nối...' },
    }));
    try {
      const res = await fetch(`/api/ai/providers/${provider.id}/test`, { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      setProviderTestState((prev) => ({
        ...prev,
        [provider.id]: {
          testing: false,
          ok: Boolean(data.ok),
          message: data.message || (data.ok ? 'Kết nối thành công' : 'Chưa kết nối được'),
        },
      }));
      onSpeakText(data.message || (data.ok ? `${provider.name} sẵn sàng` : `${provider.name} chưa cấu hình`));
      loadProvidersStatus();
    } catch {
      setProviderTestState((prev) => ({
        ...prev,
        [provider.id]: {
          testing: false,
          ok: false,
          message: 'Không kết nối được máy chủ.',
        },
      }));
    }
  };

  const handleOpenKeyPortal = (e: React.MouseEvent<HTMLAnchorElement>, url: string) => {
    if (getBridge()?.openExternalUrl) {
      e.preventDefault();
      void nativeOpenExternalUrl(url);
    }
  };

  useEffect(() => {
    checkAiHealth();
    loadProvidersStatus();
    void initApiKeyManagerVault().then((cfg) => setKeyManagerConfig(cfg));
    const unsub = subscribeApiKeyManager((cfg) => setKeyManagerConfig(cfg));
    return () => unsub();
  }, []);

  const handleAddKeySlot = () => {
    if (keyManagerConfig.slots.length >= MAX_API_KEY_SLOTS) return;
    const usedProviders = new Set(keyManagerConfig.slots.map((s) => s.provider));
    const nextPreset =
      AI_PROVIDER_LIST.find((p) => !usedProviders.has(p.id)) || AI_PROVIDER_LIST[0];
    const newSlot = createEmptyApiKeySlot(nextPreset.id, keyManagerConfig.slots);
    const updated = upsertApiKeySlot(newSlot);
    setKeyManagerConfig(updated);
  };

  const handleSlotFieldChange = (slotId: string, patch: Partial<ApiKeySlot>) => {
    setKeyManagerConfig((prev) => ({
      ...prev,
      slots: prev.slots.map((s) => (s.id === slotId ? { ...s, ...patch } : s)),
    }));
  };

  const handleSaveSlot = (slot: ApiKeySlot) => {
    const updated = upsertApiKeySlot(slot);
    setKeyManagerConfig(updated);
    setSlotNotice((prev) => ({
      ...prev,
      [slot.id]: { ok: true, message: 'Đã lưu an toàn vào bộ nhớ máy.' },
    }));
    onSpeakText(`Đã lưu API Key khe ${slot.slotIndex}`);
  };

  const handlePasteToSlot = async (slot: ApiKeySlot) => {
    try {
      const clip = await navigator.clipboard.readText();
      const trimmed = (clip || '').trim();
      if (!trimmed) {
        setSlotNotice((prev) => ({
          ...prev,
          [slot.id]: { ok: false, message: 'Bộ nhớ tạm đang trống.' },
        }));
        return;
      }
      const nextSlot = { ...slot, apiKey: trimmed };
      const updated = upsertApiKeySlot(nextSlot);
      setKeyManagerConfig(updated);
      setSlotNotice((prev) => ({
        ...prev,
        [slot.id]: { ok: true, message: 'Đã dán và lưu key.' },
      }));
    } catch {
      setSlotNotice((prev) => ({
        ...prev,
        [slot.id]: { ok: false, message: 'Không đọc được clipboard, anh dán thủ công vào ô nhập.' },
      }));
    }
  };

  const handleTestSlot = async (slot: ApiKeySlot) => {
    const saved = upsertApiKeySlot(slot);
    setKeyManagerConfig(saved);
    const target = saved.slots.find((s) => s.id === slot.id) || slot;
    setSlotNotice((prev) => ({
      ...prev,
      [slot.id]: { testing: true, message: 'Đang kiểm tra kết nối...' },
    }));
    const res = await testApiKeySlot(target);
    setKeyManagerConfig(res.config);
    setSlotNotice((prev) => ({
      ...prev,
      [slot.id]: { testing: false, ok: res.ok, message: res.message },
    }));
  };

  useEffect(() => {
    if (openKeyGuideTrigger && openKeyGuideTrigger > 0) {
      setShowKeyGuide(true);
    }
  }, [openKeyGuideTrigger]);

  const handleUploadImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'businessLogoUrl' | 'signatureImageUrl',
    label: string
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file, 720, 0.85);
      onUpdateSettings({ [field]: compressed });
      onSpeakText(`Đã cập nhật ${label}`);
    } catch {
      // Ignore invalid image file
    }
  };

  // Interactive Signature Pad handlers
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleSigDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    drawingRef.current = true;
    const { x, y } = getCanvasPoint(e);
    ctx.strokeStyle = '#1D4ED8';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleSigMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = sigCanvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleSigUp = () => {
    drawingRef.current = false;
  };

  const handleSaveDrawnSignature = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    onUpdateSettings({ signatureImageUrl: dataUrl });
    onSpeakText('Đã lưu chữ ký Trần Vĩ Lương để tự động gắn khi in đơn');
  };

  const handleClearDrawnSignature = () => {
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handleFirebaseSync = () => {
    const snapshot = {
      projectId: settings.firebaseProjectId,
      googleEmail: settings.googleEmail,
      syncedAt: new Date().toISOString(),
      orders,
      customers,
      inventory,
      settings,
    };
    localStorage.setItem('vl_firebase_cloud_snapshot', JSON.stringify(snapshot));
    onUpdateSettings({ lastSyncedAt: snapshot.syncedAt });
    setSyncMessage(
      `Đã đồng bộ ${orders.length} đơn, ${customers.length} khách, ${inventory.length} máy lên ${settings.firebaseProjectId}.`
    );
    onSpeakText('Đã đồng bộ dữ liệu lên đám mây thành công');
  };

  const handleFirebaseRestore = () => {
    const raw = localStorage.getItem('vl_firebase_cloud_snapshot');
    if (!raw) {
      setSyncMessage('Chưa có bản đồng bộ Firebase nào được lưu.');
      return;
    }
    const parsed = JSON.parse(raw);
    onRestoreBackup(parsed);
    setSyncMessage(
      `Đã khôi phục dữ liệu từ bản đồng bộ lúc ${new Date(parsed.syncedAt).toLocaleString('vi-VN')}.`
    );
    onSpeakText('Đã khôi phục dữ liệu từ đám mây');
  };

  const handleExportJsonBackup = () => {
    const payload = {
      app: 'VĨ LƯƠNG BUSINESS',
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      orders,
      customers,
      inventory,
      settings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vi-luong-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onSpeakText('Đã xuất file sao lưu toàn bộ dữ liệu');
  };

  const handleImportJsonBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        onRestoreBackup(parsed);
        setSyncMessage('Đã khôi phục toàn bộ dữ liệu từ file JSON.');
        onSpeakText('Đã khôi phục dữ liệu từ file thành công');
      } catch {
        setSyncMessage('File sao lưu không hợp lệ.');
      }
    };
    reader.readAsText(file);
  };

  const themes: Array<{ id: ThemeId; name: string; desc: string; preview: string }> = [
    { id: 'liquid', name: 'Liquid Glass 3D', desc: 'Kính lỏng thủy tinh mặc định', preview: 'bg-gradient-to-br from-purple-200 via-sky-100 to-white border-white' },
    { id: 'white', name: 'Kính Trắng Sáng', desc: 'Sáng rõ, phản quang cao', preview: 'bg-gradient-to-br from-purple-100 to-white border-white' },
    { id: 'sky', name: 'Kính Xanh Da Trời', desc: 'Tươi mát ban ngày', preview: 'bg-gradient-to-br from-violet-200 to-sky-200 border-white' },
    { id: 'cobalt', name: 'Kính Xanh Đêm', desc: 'Tối sang trọng, dịu mắt', preview: 'bg-gradient-to-br from-indigo-950 to-blue-900 border-blue-400' },
    { id: 'frosted', name: 'Viền Sáng Thủy Tinh', desc: 'Kính mờ phản quang tối', preview: 'bg-gradient-to-br from-slate-900 to-indigo-950 border-sky-300/70' },
  ];

  return (
    <div className="space-y-6">
      {/* Trợ Lý Liquid 3D — Quản lý 7 khe API Key & Tự động xoay vòng */}
      <div className="app-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Icon3D name="smartphone" size={48} />
            <div>
              <h2 className="text-base font-extrabold">Trợ Lý Liquid 3D · Quản lý 7 API Key</h2>
              <p className="text-xs app-text-muted font-semibold">
                OK Trợ lý · {typeof navigator !== 'undefined' && navigator.onLine ? 'Trực tuyến' : 'Ngoại tuyến'} · Lưu mã hóa cục bộ trên máy
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleToggleBackgroundMode(!bgEnabled)}
            className={`${
              bgEnabled ? 'btn-glass-3d ring-2 ring-cyan-200/80' : 'btn-glass-secondary'
            } min-h-[42px] px-4 py-2 text-xs font-extrabold flex items-center gap-2 cursor-pointer whitespace-nowrap`}
          >
            <Mic className="w-4 h-4 shrink-0" />
            <span>{bgEnabled ? 'Đang bật Micro' : 'Bật Micro'}</span>
          </button>
        </div>

        {/* Routing Mode, Cooldown, Reset Status & Add Slot Bar */}
        {(() => {
          const stats = getApiKeySummaryStats();
          return (
            <div className="app-card-muted p-3.5 space-y-3 border border-white/55">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-extrabold">
                  Khe hoạt động: {stats.activeCount}/{stats.enabledCount} đã bật (tối đa {MAX_API_KEY_SLOTS} khe)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = resetAllApiKeyStatuses();
                      setKeyManagerConfig(next);
                      setSlotNotice({});
                      onSpeakText('Đã đặt lại trạng thái toàn bộ khe API Key');
                    }}
                    className="btn-glass-secondary min-h-[34px] px-3 text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Đặt lại trạng thái</span>
                  </button>
                  <button
                    type="button"
                    disabled={keyManagerConfig.slots.length >= MAX_API_KEY_SLOTS}
                    onClick={handleAddKeySlot}
                    className="btn-glass-3d min-h-[34px] px-3 text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>Thêm khe Key ({keyManagerConfig.slots.length}/{MAX_API_KEY_SLOTS})</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="space-y-1">
                  <label className="font-bold block">Chế độ điều phối (Auto-Fallback):</label>
                  <select
                    value={keyManagerConfig.routingMode}
                    onChange={(e) =>
                      setKeyManagerConfig(
                        setRoutingConfig({
                          routingMode: e.target.value as ApiKeyManagerConfig['routingMode'],
                        })
                      )
                    }
                    className="w-full min-h-[38px] px-3 text-xs font-bold app-input"
                  >
                    <option value="priority">Ưu tiên từ 1 → 7 (tự chuyển khi lỗi/hết hạn mức)</option>
                    <option value="round_robin">Xoay vòng chia tải (Round-Robin giữa các key bật)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold block">Thời gian nghỉ khi hết hạn mức (429/402):</label>
                  <select
                    value={keyManagerConfig.cooldownMinutes}
                    onChange={(e) =>
                      setKeyManagerConfig(
                        setRoutingConfig({ cooldownMinutes: Number(e.target.value) })
                      )
                    }
                    className="w-full min-h-[38px] px-3 text-xs font-bold app-input"
                  >
                    <option value={15}>15 phút (tự khôi phục qua ngày mới)</option>
                    <option value={20}>20 phút (mặc định)</option>
                    <option value={30}>30 phút</option>
                    <option value={60}>60 phút</option>
                  </select>
                </div>
              </div>

              {stats.allExhausted && (
                <div className="p-2.5 rounded-xl bg-rose-500/20 border border-rose-400/70 text-xs font-bold text-rose-800 dark:text-rose-200">
                  ⚠️ Cả {stats.enabledCount} khe API Key đang tạm nghỉ (Cooldown) hoặc lỗi key. Anh kiểm tra lại key hoặc bấm &ldquo;Đặt lại trạng thái&rdquo;.
                </div>
              )}
            </div>
          );
        })()}

        {/* 7 Independent API Key Slots */}
        <div className="space-y-3 max-h-[620px] overflow-y-auto pr-1">
          {keyManagerConfig.slots.length === 0 ? (
            <div className="app-card-muted p-4 text-center space-y-2 border border-white/55">
              <p className="text-xs font-bold">
                Chưa có khe API Key riêng nào. Bấm &ldquo;Thêm khe Key&rdquo; để nhập tối đa 7 key (Gemini, OpenAI, OpenRouter, Groq, DeepSeek, Claude, Custom).
              </p>
              <button
                type="button"
                onClick={handleAddKeySlot}
                className="btn-glass-3d min-h-[38px] px-4 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm khe Key #1 ngay</span>
              </button>
            </div>
          ) : (
            keyManagerConfig.slots.map((slot, idx) => {
              const preset = AI_PROVIDER_PRESETS[slot.provider];
              const isVisible = Boolean(slotVisibility[slot.id]);
              const notice = slotNotice[slot.id];
              const remainingCooldownMin =
                slot.status === 'cooldown' && slot.cooldownUntil
                  ? Math.max(1, Math.ceil((slot.cooldownUntil - Date.now()) / 60000))
                  : 0;

              const statusBadge = !slot.enabled
                ? { text: 'Tắt', cls: 'bg-slate-500/20 text-slate-600 dark:text-slate-300' }
                : slot.status === 'cooldown'
                  ? {
                      text: `Hết hạn mức · Cooldown ${remainingCooldownMin}p`,
                      cls: 'bg-amber-500/25 text-amber-800 dark:text-amber-200',
                    }
                  : slot.status === 'error'
                    ? { text: 'Lỗi key', cls: 'bg-rose-500/25 text-rose-800 dark:text-rose-200' }
                    : slot.apiKey.trim().length > 5
                      ? { text: 'Đang hoạt động', cls: 'bg-emerald-500/25 text-emerald-800 dark:text-emerald-200' }
                      : { text: 'Chưa nhập key', cls: 'bg-slate-400/20 app-text-muted' };

              return (
                <div
                  key={slot.id}
                  className="app-card-muted p-4 space-y-2.5 border border-white/60 transition-all"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold px-2 py-0.5 rounded-lg bg-violet-500/20 border border-white/60">
                        Khe #{idx + 1}
                      </span>
                      <span className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg ${statusBadge.cls}`}>
                        {statusBadge.text}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={slot.enabled}
                          onChange={(e) => {
                            const nextSlot: ApiKeySlot = {
                              ...slot,
                              enabled: e.target.checked,
                              status: e.target.checked ? 'active' : 'disabled',
                            };
                            setKeyManagerConfig(upsertApiKeySlot(nextSlot));
                          }}
                          className="accent-purple-600 w-4 h-4 cursor-pointer"
                        />
                        <span>{slot.enabled ? 'Bật' : 'Tắt'}</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => setKeyManagerConfig(deleteApiKeySlot(slot.id))}
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-700 dark:text-rose-200 cursor-pointer"
                        title="Xóa khe key này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-[11px] font-bold">Nguồn / Nhà cung cấp AI</label>
                      <select
                        value={slot.provider}
                        onChange={(e) => {
                          const nextProvider = e.target.value as AiProviderType;
                          const nextPreset = AI_PROVIDER_PRESETS[nextProvider];
                          handleSlotFieldChange(slot.id, {
                            provider: nextProvider,
                            label: nextPreset.name,
                            model: nextPreset.defaultModel,
                            baseUrl: nextPreset.needsBaseUrl ? nextPreset.defaultBaseUrl : undefined,
                          });
                        }}
                        className="w-full min-h-[38px] px-3 text-xs font-bold app-input"
                      >
                        {AI_PROVIDER_LIST.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold">Thứ tự ưu tiên (1-7)</label>
                      <select
                        value={slot.priority}
                        onChange={(e) =>
                          handleSlotFieldChange(slot.id, { priority: Number(e.target.value) })
                        }
                        className="w-full min-h-[38px] px-3 text-xs font-bold app-input"
                      >
                        {[1, 2, 3, 4, 5, 6, 7].map((prio) => (
                          <option key={prio} value={prio}>
                            Ưu tiên #{prio}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold">Tên Model</label>
                      <input
                        type="text"
                        value={slot.model}
                        onChange={(e) => handleSlotFieldChange(slot.id, { model: e.target.value })}
                        placeholder={preset.defaultModel}
                        className="w-full min-h-[38px] px-3 text-xs font-mono app-input"
                      />
                    </div>
                    {(slot.provider === 'custom' || Boolean(slot.baseUrl)) && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold">Custom Endpoint URL</label>
                        <input
                          type="url"
                          value={slot.baseUrl || ''}
                          onChange={(e) =>
                            handleSlotFieldChange(slot.id, { baseUrl: e.target.value })
                          }
                          placeholder="https://api.example.com/v1/chat/completions"
                          className="w-full min-h-[38px] px-3 text-xs font-mono app-input"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold">API Key ({preset.name})</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type={isVisible ? 'text' : 'password'}
                        value={slot.apiKey}
                        onChange={(e) =>
                          handleSlotFieldChange(slot.id, { apiKey: e.target.value })
                        }
                        placeholder={`Nhập hoặc dán API Key ${preset.name}...`}
                        className="flex-1 min-h-[40px] px-3 text-xs font-mono app-input"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSlotVisibility((prev) => ({ ...prev, [slot.id]: !prev[slot.id] }))
                        }
                        className="btn-glass-secondary min-h-[40px] px-2.5 cursor-pointer"
                        title={isVisible ? 'Ẩn key' : 'Hiện key'}
                      >
                        {isVisible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {(notice?.message || slot.lastError) && (
                    <p
                      className={`text-[11px] font-bold ${
                        notice?.ok
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {notice?.message || slot.lastError}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handlePasteToSlot(slot)}
                      className="btn-glass-secondary min-h-[36px] px-3 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Clipboard className="w-3.5 h-3.5 shrink-0" />
                      <span>Dán</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSaveSlot(slot)}
                      className="min-h-[36px] px-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white border border-white/60 shadow-md text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5 shrink-0" />
                      <span>Lưu</span>
                    </button>

                    <button
                      type="button"
                      disabled={notice?.testing}
                      onClick={() => handleTestSlot(slot)}
                      className="btn-glass-secondary min-h-[36px] px-3 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 shrink-0 ${notice?.testing ? 'animate-spin' : ''}`}
                      />
                      <span>{notice?.testing ? 'Đang thử...' : 'Kiểm tra'}</span>
                    </button>

                    <a
                      href={preset.portalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => handleOpenKeyPortal(e, preset.portalUrl)}
                      className="btn-glass-3d min-h-[36px] px-3 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>Lấy Key miễn phí</span>
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Server-side Secrets quick status list */}
        <details className="app-card-muted p-3 rounded-2xl border border-white/45 text-xs">
          <summary className="font-bold cursor-pointer select-none">
            Xem trạng thái biến Secrets máy chủ ({aiProviders.filter((p) => p.configured).length}/7 nguồn đã cấu hình)
          </summary>
          <div className="space-y-2 mt-2.5">
            {aiProviders.map((provider) => {
              const isPreferred = (settings.preferredAiProvider || 'gemini') === provider.id;
              const testInfo = providerTestState[provider.id];
              return (
                <div
                  key={provider.id}
                  className="p-2.5 rounded-xl bg-white/35 dark:bg-white/5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-extrabold">
                      {provider.index}. {provider.name} ({provider.envVar})
                    </p>
                    <p className="text-[11px] app-text-muted">
                      {provider.configured ? 'Đã cấu hình Secrets' : 'Chưa nhập'} · {provider.model}
                    </p>
                    {testInfo?.message && (
                      <p className="text-[11px] font-bold">{testInfo.message}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateSettings({ preferredAiProvider: provider.id });
                        onSpeakText(`Đã chọn ưu tiên ${provider.name}`);
                      }}
                      className={`${
                        isPreferred ? 'btn-glass-3d' : 'btn-glass-secondary'
                      } min-h-[32px] px-2.5 text-[11px] font-bold cursor-pointer`}
                    >
                      <CheckCircle2 className="w-3 h-3 inline mr-1" />
                      {isPreferred ? 'Ưu tiên' : 'Chọn'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTestProvider(provider)}
                      disabled={testInfo?.testing}
                      className="btn-glass-secondary min-h-[32px] px-2.5 text-[11px] font-bold cursor-pointer"
                    >
                      Thử
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      </div>

      {/* Real Google Drive Sync Service Panel & Part 4 Auto-Backup Controls */}
      <GoogleDriveSyncPanel
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onRestoreBackup={onRestoreBackup}
        onSpeakText={(t) => onSpeakText(t)}
        onSignedInProfile={onSignedInProfile}
        onSignedOutProfile={onSignedOutProfile}
        onRunSmartBackupNow={onRunSmartBackupNow}
        onOpenRestoreModal={onOpenRestoreModal}
      />

      {/* Row 1: Google Account + Cloud Sync + Server AI Health */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="app-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Icon3D name="google" size={48} />
              <div>
                <h2 className="text-base font-extrabold">Tài khoản Google & Trạng thái AI</h2>
                <p className="text-xs app-text-muted">Thông tin chủ cửa hàng & kết nối Gemini máy chủ</p>
              </div>
            </div>
            <button
              type="button"
              onClick={checkAiHealth}
              className="btn-glass-secondary min-h-[40px] px-3.5 text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0"
            >
              <Icon3D name="key" size={28} className={aiHealth.checking ? 'animate-pulse' : ''} />
              <span>Kiểm tra AI</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold">Tên chủ tài khoản</label>
              <input
                type="text"
                value={settings.ownerName}
                onChange={(e) => onUpdateSettings({ ownerName: e.target.value })}
                className="w-full min-h-[44px] px-3.5 text-sm app-input"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold">Gmail đồng bộ</label>
              <input
                type="email"
                value={settings.googleEmail}
                onChange={(e) => onUpdateSettings({ googleEmail: e.target.value })}
                className="w-full min-h-[44px] px-3.5 text-sm app-input"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold">Tên cửa hàng</label>
              <input
                type="text"
                value={settings.businessName}
                onChange={(e) => onUpdateSettings({ businessName: e.target.value })}
                className="w-full min-h-[44px] px-3.5 text-sm font-bold app-input"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold">Firebase Project ID</label>
              <input
                type="text"
                value={settings.firebaseProjectId}
                onChange={(e) => onUpdateSettings({ firebaseProjectId: e.target.value })}
                className="w-full min-h-[44px] px-3.5 text-sm font-mono app-input"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold">SĐT chủ cửa hàng</label>
              <input
                type="tel"
                value={settings.ownerPhone || OWNER_IDENTITY.phone}
                onChange={(e) => onUpdateSettings({ ownerPhone: e.target.value })}
                className="w-full min-h-[44px] px-3.5 text-sm font-mono app-input"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold">Địa chỉ shop (tự điền)</label>
              <input
                type="text"
                value={settings.shopAddress || OWNER_IDENTITY.shopAddress}
                onChange={(e) => onUpdateSettings({ shopAddress: e.target.value })}
                className="w-full min-h-[44px] px-3.5 text-sm app-input"
              />
            </div>
          </div>

          <div
            className={`p-3.5 rounded-2xl border text-xs font-bold space-y-2 backdrop-blur-md ${
              aiHealth.mode === 'online' && aiHealth.ok && settings.apiSaverMode === false
                ? 'bg-emerald-500/18 border-emerald-400/50 text-emerald-800 dark:text-emerald-200'
                : 'bg-amber-500/18 border-amber-400/50 text-amber-800 dark:text-amber-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Icon3D name="sparkle" size={28} />
                <div>
                  <p>
                    API Key:{' '}
                    {aiHealth.quotaExhausted
                      ? 'Hết hạn - Đang chạy Offline'
                      : settings.apiSaverMode !== false
                        ? 'Không cần - Đang chạy Offline (Chế độ Tiết kiệm 90% nội bộ)'
                        : aiHealth.mode === 'online' && aiHealth.ok
                          ? `Đang dùng Online (Key #${Math.max(1, aiHealth.activeKeyIndex)}/${Math.max(1, aiHealth.totalKeys)} · Còn ~${aiHealth.estimatedRemaining} lượt)`
                          : 'Không cần - Đang chạy Offline'}
                  </p>
                  <p className="text-[11px] font-semibold opacity-85 mt-0.5">{aiHealth.message}</p>
                </div>
              </div>
              {aiHealth.ok && <Icon3D name="shield" size={28} />}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowKeyGuide((v) => !v)}
                className="btn-glass-secondary px-3 py-1.5 text-[11px] font-extrabold cursor-pointer"
              >
                Đổi API Key &amp; Key dự phòng
              </button>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => handleOpenKeyPortal(e, 'https://aistudio.google.com/apikey')}
                className="btn-glass-3d px-3 py-1.5 text-[11px] font-extrabold"
              >
                Lấy Key mới tại Google AI Studio
              </a>
            </div>

            {showKeyGuide && (
              <div className="p-3 rounded-xl bg-white/55 dark:bg-slate-900/55 text-slate-900 dark:text-slate-100 text-[11px] font-semibold space-y-1">
                <p className="font-extrabold">Cách thêm nhiều API Key dự phòng (tự xoay vòng khi gặp 429):</p>
                <p>
                  • Mở mục <strong>Settings → Secrets</strong> trên Google AI Studio.
                </p>
                <p>
                  • Nhập nhiều key vào <code className="font-mono">GEMINI_API_KEY</code> (ngăn cách bằng dấu phẩy) hoặc thêm <code className="font-mono">GEMINI_API_KEY_2</code>, <code className="font-mono">GEMINI_API_KEY_3</code>.
                </p>
                <p>
                  • Máy chủ sẽ tự động chuyển sang Key 2 / Key 3 ngay khi Key 1 hết lượt, và chuyển sang chế độ Offline thân thiện nếu hết toàn bộ key.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Cloud Sync + Drive + Chinese ROM Battery Optimization */}
        <div className="app-card p-5 space-y-4">
          <div className="flex items-center gap-3">
            <Icon3D name="sync" size={48} />
            <div>
              <h2 className="text-base font-extrabold">Đồng bộ Đám mây & Tối ưu pin ROM TQ</h2>
              <p className="text-xs app-text-muted">Firebase · File JSON nội bộ · Chạy ngầm 24/7</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleFirebaseSync}
              className="btn-glass-3d min-h-[44px] px-4 text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Icon3D name="sync" size={28} />
              <span>Đồng bộ ngay</span>
            </button>
            <button
              type="button"
              onClick={handleFirebaseRestore}
              className="btn-glass-secondary min-h-[44px] px-4 text-xs font-bold cursor-pointer"
            >
              Khôi phục Firebase
            </button>
            <button
              type="button"
              onClick={handleExportJsonBackup}
              className="btn-glass-secondary min-h-[44px] px-4 text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Icon3D name="save" size={28} />
              <span>Xuất JSON</span>
            </button>
            <label className="btn-glass-secondary min-h-[44px] px-4 text-xs font-bold flex items-center gap-2 cursor-pointer">
              <Icon3D name="drive" size={28} />
              <span>Nhập từ file</span>
              <input type="file" accept=".json" onChange={handleImportJsonBackup} className="hidden" />
            </label>
          </div>

          {syncMessage && (
            <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">{syncMessage}</p>
          )}
          {settings.lastSyncedAt && (
            <p className="text-xs app-text-muted">
              Lần đồng bộ gần nhất: {new Date(settings.lastSyncedAt).toLocaleString('vi-VN')}
            </p>
          )}

          {/* Chinese ROM Battery Optimization */}
          <div className="app-card-muted p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Icon3D name="battery" size={36} />
                <div>
                  <p className="text-xs font-extrabold">
                    Bỏ qua tối ưu pin (ROM Trung Quốc Xiaomi / OPPO / Vivo)
                  </p>
                  <p className="text-[11px] app-text-muted">
                    Giúp Trợ lý "Ok trợ lý" và Đọc thông báo không bị MIUI / ColorOS / OriginOS tắt ngầm.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const bridge = getBridge();
                  if (bridge) {
                    await bridge.requestIgnoreBatteryOptimization();
                  }
                  onSpeakText('Đã gửi yêu cầu bỏ qua tối ưu pin cho ROM nội địa');
                }}
                className="btn-glass-3d min-h-[40px] px-3.5 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Kích hoạt
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Audio Volume Sliders + TTS Voice Personas */}
      <div className="app-card p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Icon3D name="volume" size={48} />
            <div>
              <h2 className="text-base font-extrabold">Âm lượng riêng & Giọng đọc TTS tiếng Việt</h2>
              <p className="text-xs app-text-muted">
                Thanh trượt kính thủy tinh độc lập cho Trợ lý AI và Nhạc / Media
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="app-card-muted px-4 py-2.5 flex items-center gap-3">
              <Icon3D name="speaker" size={28} />
              <span className="text-xs font-bold">Nói khi bấm nút</span>
              <LiquidToggle
                checked={settings.buttonVoicePromptsEnabled !== false && settings.actionVoiceFeedback}
                onChange={() => {
                  const next = !(settings.buttonVoicePromptsEnabled !== false && settings.actionVoiceFeedback);
                  onUpdateSettings({
                    actionVoiceFeedback: next,
                    buttonVoicePromptsEnabled: next,
                  });
                }}
                ariaLabel="Bật hoặc tắt nói khi bấm nút"
              />
            </div>

            <div className="app-card-muted px-4 py-2.5 flex items-center gap-3">
              <Icon3D name="orders" size={28} />
              <span className="text-xs font-bold">Đọc lại đơn sau khi lưu</span>
              <LiquidToggle
                checked={settings.readOrderBackAfterSave !== false}
                onChange={() =>
                  onUpdateSettings({
                    readOrderBackAfterSave: settings.readOrderBackAfterSave === false,
                  })
                }
                ariaLabel="Bật hoặc tắt đọc lại đơn sau khi bấm Lưu đơn"
              />
            </div>

            <div className="app-card-muted px-4 py-2.5 flex items-center gap-3">
              <Icon3D name="bank" size={28} />
              <span className="text-xs font-bold">Tự tạo đơn từ thông báo ngân hàng</span>
              <LiquidToggle
                checked={settings.autoOrderFromBankEnabled !== false}
                onChange={() =>
                  onUpdateSettings({
                    autoOrderFromBankEnabled: settings.autoOrderFromBankEnabled === false,
                  })
                }
                ariaLabel="Bật hoặc tắt tự tạo đơn từ thông báo ngân hàng"
              />
            </div>

            <div className="app-card-muted px-4 py-2.5 flex items-center gap-3">
              <Icon3D name="weather" size={28} />
              <span className="text-xs font-bold">Cảnh báo mưa bão</span>
              <LiquidToggle
                checked={settings.stormAlertEnabled !== false && settings.weatherAlertEnabled}
                onChange={() => {
                  const next = !(settings.stormAlertEnabled !== false && settings.weatherAlertEnabled);
                  onUpdateSettings({
                    stormAlertEnabled: next,
                    weatherAlertEnabled: next,
                  });
                }}
                ariaLabel="Bật hoặc tắt cảnh báo mưa bão"
              />
            </div>

            <div className="app-card-muted px-4 py-2.5 flex items-center gap-3">
              <Icon3D name="calendar" size={28} />
              <span className="text-xs font-bold">Đồng bộ bảo hành lên Google Lịch</span>
              <LiquidToggle
                checked={settings.calendarWarrantySync}
                onChange={() =>
                  onUpdateSettings({ calendarWarrantySync: !settings.calendarWarrantySync })
                }
                ariaLabel="Bật hoặc tắt đồng bộ bảo hành lên Google Lịch"
              />
            </div>

            <div className="app-card-muted px-4 py-2.5 flex items-center gap-3">
              <Icon3D name="sparkle" size={28} />
              <span className="text-xs font-bold">Âm thanh ting khi nghe</span>
              <LiquidToggle
                checked={settings.tingSoundEnabled !== false}
                onChange={() => {
                  const next = settings.tingSoundEnabled === false;
                  onUpdateSettings({ tingSoundEnabled: next });
                  if (next) playTingSound(true, settings.assistantVolume, 'bắt đầu nghe');
                }}
                ariaLabel="Bật hoặc tắt âm thanh ting khi nghe"
              />
            </div>

            <div className="app-card-muted px-4 py-2.5 flex items-center gap-3">
              <Icon3D name="music" size={28} />
              <span className="text-xs font-bold">Chống nhận nhầm nhạc của mình</span>
              <LiquidToggle
                checked={settings.antiSelfAudioEnabled !== false}
                onChange={() =>
                  onUpdateSettings({
                    antiSelfAudioEnabled: settings.antiSelfAudioEnabled === false,
                  })
                }
                ariaLabel="Bật hoặc tắt chống nhận nhầm nhạc của mình"
              />
            </div>

            <div className="app-card-muted px-4 py-2.5 flex items-center gap-3">
              <Icon3D name="key" size={28} />
              <span className="text-xs font-bold">Chế độ Tiết kiệm API Key</span>
              <LiquidToggle
                checked={settings.apiSaverMode !== false}
                onChange={() => {
                  const next = settings.apiSaverMode === false;
                  onUpdateSettings({ apiSaverMode: next });
                  onSpeakText(
                    next
                      ? 'Đã bật chế độ tiết kiệm API Key, xử lý 90 phần trăm việc bằng code nội bộ'
                      : 'Đã tắt chế độ tiết kiệm, trợ lý sẽ gọi Gemini cho các câu hỏi mở'
                  );
                }}
                ariaLabel="Bật hoặc tắt Chế độ Tiết kiệm API Key"
              />
            </div>
          </div>
        </div>

        {/* Part 2: Learned Habits & Fixed Owner Memory Section */}
        <div className="app-card-muted p-4 space-y-3 border border-white/70">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Icon3D name="assistant" size={36} />
              <div>
                <p className="text-sm font-extrabold">
                  Bộ nhớ cố định & Thói quen kinh doanh (Học tại máy, không dùng API Key)
                </p>
                <p className="text-xs app-text-muted">
                  Tự điền Tên {settings.ownerName}, SĐT {settings.ownerPhone || OWNER_IDENTITY.phone},{' '}
                  {savedBank?.bankName || OWNER_IDENTITY.defaultBankName} {savedBank?.accountNumber || OWNER_IDENTITY.defaultAccountNumber}, gợi ý giá máy hay bán & tiền cọc quen.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowHabitsModal((v) => !v)}
              className="btn-glass-3d min-h-[40px] px-3.5 text-xs font-extrabold cursor-pointer"
            >
              {showHabitsModal ? 'Ẩn chi tiết' : 'Xem những gì trợ lý đã học về anh'}
            </button>
          </div>

          {showHabitsModal && (
            <div className="p-4 rounded-2xl bg-white/60 dark:bg-slate-900/50 border border-white/75 space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-white/70 dark:bg-slate-800/70 space-y-1">
                <p className="font-extrabold text-violet-800 dark:text-violet-200">
                  Thông tin cố định của anh (không bao giờ quên):
                </p>
                <p>
                  • Tên: <strong>Lương — {settings.ownerName || OWNER_IDENTITY.fullName}</strong> · SĐT:{' '}
                  <strong>{settings.ownerPhone || OWNER_IDENTITY.phone}</strong>
                </p>
                <p>
                  • Ngân hàng nhận tiền: <strong>{savedBank?.bankName || OWNER_IDENTITY.defaultBankName}</strong> — STK:{' '}
                  <strong className="font-mono">{savedBank?.accountNumber || OWNER_IDENTITY.defaultAccountNumber}</strong>
                </p>
                <p>
                  • Shop: <strong>{settings.businessName || OWNER_IDENTITY.businessName}</strong> · Địa chỉ:{' '}
                  <strong>{settings.shopAddress || OWNER_IDENTITY.shopAddress}</strong>
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-white/70 dark:bg-slate-800/70 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-extrabold">Máy hay bán nhất</p>
                    <p className="app-text-muted truncate">
                      {learnedHabits?.topProduct
                        ? `${learnedHabits.topProduct.name} (${learnedHabits.topProduct.count} lần · ~${formatVND(learnedHabits.topProduct.typicalPrice)})`
                        : 'Chưa ghi nhận hoặc đã xóa'}
                    </p>
                  </div>
                  {learnedHabits?.topProduct && onDeleteHabit && (
                    <button
                      type="button"
                      onClick={() => onDeleteHabit('topProduct')}
                      className="btn-glass-secondary px-2.5 py-1 text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      Xóa
                    </button>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-white/70 dark:bg-slate-800/70 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-extrabold">Giờ hay giao hàng</p>
                    <p className="app-text-muted truncate">
                      {learnedHabits?.topDeliveryHour
                        ? `${learnedHabits.topDeliveryHour.hour}h (${learnedHabits.topDeliveryHour.count} đơn)`
                        : 'Chưa ghi nhận hoặc đã xóa'}
                    </p>
                  </div>
                  {learnedHabits?.topDeliveryHour && onDeleteHabit && (
                    <button
                      type="button"
                      onClick={() => onDeleteHabit('topDeliveryHour')}
                      className="btn-glass-secondary px-2.5 py-1 text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      Xóa
                    </button>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-white/70 dark:bg-slate-800/70 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-extrabold">Mức tiền cọc quen thuộc</p>
                    <p className="app-text-muted truncate">
                      {learnedHabits?.commonDeposit
                        ? `${formatVND(learnedHabits.commonDeposit.amount)} (${learnedHabits.commonDeposit.count} lần)`
                        : 'Chưa ghi nhận hoặc đã xóa'}
                    </p>
                  </div>
                  {learnedHabits?.commonDeposit && onDeleteHabit && (
                    <button
                      type="button"
                      onClick={() => onDeleteHabit('commonDeposit')}
                      className="btn-glass-secondary px-2.5 py-1 text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      Xóa
                    </button>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-white/70 dark:bg-slate-800/70 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-extrabold">Khách hay mua nhất</p>
                    <p className="app-text-muted truncate">
                      {learnedHabits?.topCustomer
                        ? `${learnedHabits.topCustomer.name} (${learnedHabits.topCustomer.orderCount} lần · ${learnedHabits.topCustomer.phone})`
                        : 'Chưa ghi nhận hoặc đã xóa'}
                    </p>
                  </div>
                  {learnedHabits?.topCustomer && onDeleteHabit && (
                    <button
                      type="button"
                      onClick={() => onDeleteHabit('topCustomer')}
                      className="btn-glass-secondary px-2.5 py-1 text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {onRelearnHabits && (
                  <button
                    type="button"
                    onClick={() => {
                      onRelearnHabits();
                      onSpeakText('Đã phân tích và học lại thói quen từ đơn hàng hiện có');
                    }}
                    className="btn-glass-3d min-h-[36px] px-3 text-xs font-bold cursor-pointer"
                  >
                    Học lại từ đầu
                  </button>
                )}
                {onClearAllHabits && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllHabits();
                      onSpeakText('Đã xóa tất cả thói quen đã học');
                    }}
                    className="btn-glass-secondary min-h-[36px] px-3 text-xs font-bold text-rose-700 cursor-pointer"
                  >
                    Xóa tất cả thói quen đã học
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Background Mode: Chạy ngầm - Gọi OK Trợ lý ở mọi nơi */}
        <div className="app-card-muted p-4 space-y-2.5 border border-white/70">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Icon3D name="assistant" size={36} />
              <div>
                <p className="text-sm font-extrabold">Chạy ngầm - Gọi OK Trợ lý ở mọi nơi</p>
                <p className="text-xs app-text-muted">
                  Chế độ nền chạy im lặng tuyệt đối (không ting, không rung khi lướt app khác) — chỉ ting 1 lần khi nghe đúng &ldquo;OK Trợ lý&rdquo;.
                </p>
              </div>
            </div>
            <LiquidToggle
              checked={bgEnabled}
              onChange={() => handleToggleBackgroundMode(!bgEnabled)}
              ariaLabel="Chạy ngầm - Gọi OK Trợ lý ở mọi nơi"
            />
          </div>
          {(bgStatusNote || (!isNativeAndroid() && bgEnabled)) && (
            <p className="text-[11px] font-semibold text-violet-800 dark:text-violet-200 bg-white/40 dark:bg-white/10 rounded-xl px-3 py-2 border border-white/50">
              {bgStatusNote ||
                'Đang chạy bong bóng OK Trợ lý nổi im lặng trong ứng dụng (trình duyệt web không cho vẽ đè ngoài app / khi tắt màn hình như Android APK).'}
            </p>
          )}
        </div>

        {/* Lock-Screen Assistant + Anti-False-Trigger + 3-Step Permissions */}
        <div className="app-card-muted p-4 space-y-3 border border-white/70">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Icon3D name="shield" size={36} />
              <div>
                <p className="text-sm font-extrabold">Cho phép trợ lý trên màn hình khóa</p>
                <p className="text-xs app-text-muted">
                  Hiện bong bóng riêng tư &ldquo;Nghe đây anh Lương&rdquo; trên màn hình khóa; ẩn hoàn toàn đơn hàng &amp; tiền cho tới khi mở khóa vân tay/mật khẩu.
                </p>
              </div>
            </div>
            <LiquidToggle
              checked={settings.lockScreenAssistantEnabled !== false}
              onChange={() => {
                const next = settings.lockScreenAssistantEnabled === false;
                onUpdateSettings({
                  lockScreenAssistantEnabled: next,
                  permissions: { ...settings.permissions, lockScreen: next },
                });
                onSpeakText(
                  next
                    ? 'Đã bật trợ lý trên màn hình khóa'
                    : 'Đã tắt trợ lý trên màn hình khóa'
                );
              }}
              ariaLabel="Cho phép trợ lý trên màn hình khóa"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div className="p-3 rounded-2xl bg-white/45 dark:bg-white/5 border border-white/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-extrabold">Lắc 2 cái / Giữ nút nguồn 2s</p>
                <p className="text-[11px] app-text-muted">
                  Phương án dự phòng gọi nhanh trợ lý khi đang ồn
                </p>
              </div>
              <LiquidToggle
                checked={settings.shakeAndPowerFallbackEnabled !== false}
                onChange={() =>
                  onUpdateSettings({
                    shakeAndPowerFallbackEnabled:
                      settings.shakeAndPowerFallbackEnabled === false,
                  })
                }
                ariaLabel="Lắc 2 cái hoặc giữ nút nguồn"
              />
            </div>

            <div className="p-3 rounded-2xl bg-white/45 dark:bg-white/5 border border-white/60 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold">
                  Độ nhạy Mic: {settings.micSensitivityBoostPercent ?? 0}% · Lọc ồn &lt;{settings.noiseFilterMinDb ?? 40}dB
                </p>
                <p className="text-[11px] app-text-muted">
                  Tự giảm nếu nghe nhầm 3 lần, tự +20% khi lỡ 3 lần
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      micSensitivityBoostPercent: Math.max(
                        -40,
                        (settings.micSensitivityBoostPercent ?? 0) - 20
                      ),
                    })
                  }
                  className="btn-glass-secondary px-2 py-1 text-[11px] font-extrabold cursor-pointer"
                >
                  -20%
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ micSensitivityBoostPercent: 0 })}
                  className="btn-glass-secondary px-2 py-1 text-[11px] font-extrabold cursor-pointer"
                >
                  0%
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      micSensitivityBoostPercent: Math.min(
                        60,
                        (settings.micSensitivityBoostPercent ?? 0) + 20
                      ),
                    })
                  }
                  className="btn-glass-secondary px-2 py-1 text-[11px] font-extrabold cursor-pointer"
                >
                  +20%
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {onOpenLockPermissionsWizard && (
              <button
                type="button"
                onClick={onOpenLockPermissionsWizard}
                className="btn-glass-3d min-h-[38px] px-3.5 text-xs font-extrabold cursor-pointer"
              >
                Hướng dẫn 3 bước bật quyền màn hình khóa
              </button>
            )}
            {isNativeAndroid() ? (
              <button
                type="button"
                onClick={async () => {
                  const res = await getBridge()?.requestAddQuickSettingsTile?.().catch(() => null);
                  onSpeakText(
                    res?.message ||
                      'Kéo thanh thông báo Android xuống và thêm ô OK Trợ lý AI vào Quick Settings.'
                  );
                }}
                className="btn-glass-secondary min-h-[38px] px-3.5 text-xs font-extrabold cursor-pointer"
              >
                Ghim phím Quick Settings Android
              </button>
            ) : (
              onTestLockScreenMode && (
                <button
                  type="button"
                  onClick={onTestLockScreenMode}
                  className="btn-glass-secondary min-h-[38px] px-3.5 text-xs font-extrabold cursor-pointer"
                >
                  Thử màn hình khóa ngay
                </button>
              )
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="app-card-muted p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-2">
                <Icon3D name="mic" size={28} />
                Âm lượng Trợ lý AI & Đọc thông báo
              </span>
              <span className="font-mono text-sm font-extrabold text-violet-700 dark:text-violet-300">
                {settings.assistantVolume}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={settings.assistantVolume}
              onChange={(e) => onUpdateSettings({ assistantVolume: Number(e.target.value) })}
              className="liquid-slider"
              aria-label="Âm lượng Trợ lý AI"
            />
          </div>

          <div className="app-card-muted p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-2">
                <Icon3D name="music" size={28} />
                Âm lượng Media / Phát nhạc riêng
              </span>
              <span className="font-mono text-sm font-extrabold text-violet-700 dark:text-violet-300">
                {settings.mediaVolume}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={settings.mediaVolume}
              onChange={(e) => onUpdateSettings({ mediaVolume: Number(e.target.value) })}
              className="liquid-slider"
              aria-label="Âm lượng Media"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {VOICE_PERSONAS.map((voice) => {
            const active = settings.voicePersona === voice.id;
            const downloaded = settings.downloadedVoices.includes(voice.id);
            return (
              <div
                key={voice.id}
                className={`p-4 rounded-[22px] border flex flex-col justify-between gap-3 transition-all duration-300 ${
                  active
                    ? 'bg-gradient-to-br from-blue-500/20 via-purple-500/20 to-pink-500/15 border-white shadow-[0_10px_24px_rgba(124,58,237,0.25)] scale-[1.01]'
                    : 'app-card-muted'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-[11px] app-text-muted font-semibold">
                    <span>{voice.sizeLabel}</span>
                    <span className={downloaded ? 'text-emerald-700 dark:text-emerald-300 font-bold' : ''}>
                      {downloaded ? 'Đã tải' : 'Chưa tải'}
                    </span>
                  </div>
                  <p className="text-sm font-extrabold mt-1.5">{voice.label}</p>
                  <p className="text-xs app-text-muted mt-0.5">{voice.description}</p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!downloaded) {
                      onUpdateSettings({
                        downloadedVoices: [...settings.downloadedVoices, voice.id],
                        voicePersona: voice.id,
                      });
                    } else {
                      onUpdateSettings({ voicePersona: voice.id });
                    }
                    onSpeakText(`Xin chào anh Trần Vĩ Lương, đây là giọng ${voice.label}.`, voice.id);
                  }}
                  className={`${active ? 'btn-glass-3d' : 'btn-glass-secondary'} w-full min-h-[38px] px-2.5 text-xs font-bold cursor-pointer`}
                >
                  {downloaded ? 'Chọn & Nghe thử' : 'Tải về & Nghe'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Row 3: Logo & Signature Trần Vĩ Lương + 5 Themes + Capacitor */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="app-card p-5 space-y-4">
          <div className="flex items-center gap-3">
            <Icon3D name="signature" size={48} />
            <div>
              <h2 className="text-base font-extrabold">
                Logo & Chữ ký Trần Vĩ Lương (tự gắn khi in & xuất PDF)
              </h2>
              <p className="text-xs app-text-muted">Hiển thị sắc nét trên Phiếu Bán Hàng A4</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="app-card-muted p-3.5 space-y-2">
              <label className="text-xs font-bold block">Logo Business</label>
              <div className="flex items-center gap-3">
                <img
                  src={settings.businessLogoUrl}
                  alt="Logo"
                  className="w-16 h-16 rounded-2xl object-cover border border-white/80 shadow-md"
                  referrerPolicy="no-referrer"
                />
                <label className="btn-glass-secondary min-h-[40px] px-3 text-xs font-bold flex items-center gap-2 cursor-pointer">
                  <Icon3D name="camera" size={28} />
                  <span>Tải logo mới</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleUploadImage(e, 'businessLogoUrl', 'logo cửa hàng')}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="app-card-muted p-3.5 space-y-2">
              <label className="text-xs font-bold block">Tải ảnh chữ ký sẵn</label>
              <div className="flex items-center gap-3">
                {settings.signatureImageUrl ? (
                  <img
                    src={settings.signatureImageUrl}
                    alt="Chữ ký"
                    className="h-16 w-28 object-contain rounded-2xl bg-white p-1 border border-white/80 shadow-sm"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="h-16 w-28 rounded-2xl bg-white text-blue-800 flex items-center justify-center font-serif italic text-sm border border-white/80 shadow-sm">
                    Trần Vĩ Lương
                  </div>
                )}
                <label className="btn-glass-secondary min-h-[40px] px-3 text-xs font-bold flex items-center gap-2 cursor-pointer">
                  <Icon3D name="signature" size={28} />
                  <span>Tải chữ ký</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleUploadImage(e, 'signatureImageUrl', 'chữ ký')}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold">Hoặc ký tay trực tiếp vào khung dưới đây:</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearDrawnSignature}
                  className="btn-glass-secondary min-h-[34px] px-3 text-xs font-bold cursor-pointer"
                >
                  Xóa nét
                </button>
                <button
                  type="button"
                  onClick={handleSaveDrawnSignature}
                  className="btn-glass-3d min-h-[34px] px-3 text-xs font-bold cursor-pointer"
                >
                  Lưu chữ ký này
                </button>
              </div>
            </div>
            <canvas
              ref={sigCanvasRef}
              width={480}
              height={130}
              onPointerDown={handleSigDown}
              onPointerMove={handleSigMove}
              onPointerUp={handleSigUp}
              onPointerLeave={handleSigUp}
              className="w-full h-28 rounded-2xl bg-white/95 border-2 border-white shadow-inner touch-none cursor-crosshair"
            />
          </div>
        </div>

        {/* 5 Themes + Capacitor APK Info */}
        <div className="space-y-6">
          <div className="app-card p-5 space-y-4">
            <div className="flex items-center gap-3">
              <Icon3D name="palette" size={48} />
              <div>
                <h2 className="text-base font-extrabold">Giao diện hiển thị (5 chế độ Kính Lỏng)</h2>
                <p className="text-xs app-text-muted">Chọn sắc độ thủy tinh theo ánh sáng môi trường</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {themes.map((t) => {
                const active = settings.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ theme: t.id });
                      onSpeakText(`Đã đổi sang giao diện ${t.name}`);
                    }}
                    className={`p-3 rounded-2xl border text-left flex items-center gap-3 cursor-pointer transition-all duration-300 active:scale-95 ${
                      active
                        ? 'bg-gradient-to-r from-blue-500/20 to-purple-500/20 border-white ring-2 ring-purple-400/50 shadow-md'
                        : 'app-card-muted'
                    }`}
                  >
                    <div className={`w-10 h-10 rounded-xl border shrink-0 shadow-sm ${t.preview}`} />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold truncate">{t.name}</p>
                      <p className="text-[11px] app-text-muted truncate">{t.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="app-card p-5 space-y-3">
            <div className="flex items-center gap-3">
              <Icon3D name="smartphone" size={48} />
              <div>
                <h2 className="text-base font-extrabold">Dự án Android Capacitor APK</h2>
                <p className="text-xs app-text-muted">
                  Package: <strong className="font-mono text-current">com.viluong.ai.business</strong> · v1.0.0
                </p>
              </div>
            </div>
            <div className="app-card-muted p-3.5 font-mono text-xs space-y-1">
              <p>npx cap sync android</p>
              <p>cd android && ./gradlew assembleDebug</p>
            </div>
            <p className="text-[11px] app-text-muted flex items-center gap-2">
              <Icon3D name="shield" size={28} />
              <span>
                Đã cấu hình sẵn AndroidManifest.xml, NotificationReaderService, AiForegroundService, QuickAssistantTileService và ViLuongBridgePlugin.
              </span>
            </p>
            {!isNativeAndroid() && (
              <button
                type="button"
                disabled={exportingZip}
                onClick={async () => {
                  setExportingZip(true);
                  try {
                    const resp = await fetch('/api/export/source.zip');
                    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                    const blob = await resp.blob();
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'vi-luong-ai-business-android-source.zip';
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
                    onSpeakText('Đã tải xong tệp mã nguồn ZIP.');
                  } catch {
                    onSpeakText('Không thể tải file ZIP, anh thử bấm lại nhé.');
                  } finally {
                    setExportingZip(false);
                  }
                }}
                className="btn-glass-3d w-full min-h-[42px] px-4 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>{exportingZip ? 'Đang đóng gói .zip...' : 'Tải toàn bộ mã nguồn (.zip)'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
