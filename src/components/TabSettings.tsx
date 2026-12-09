import React, { useState } from 'react';
import {
  AiProviderType,
  AppSettings,
  ApiKeyManagerConfig,
  GoogleUserProfile,
  LocalBackupFileEntry,
  VoicePersonaId,
} from '../types/app';
import {
  downloadAndPreviewVoicePersona,
  getPersistedDownloadedVoices,
  openSystemTtsSettings,
  previewVoicePersona,
  selectVoicePersona,
  VOICE_OPTIONS,
} from '../utils/tts';
import {
  getSlotHealthSummary,
  maskApiKey,
  PROVIDER_PRESETS,
  testSingleApiKeySlot,
} from '../utils/apiKeyManager';
import { diagnoseGoogleAuthError, signInWithGoogleAccount } from '../utils/googleAuth';
import { NativeBridgeStatus } from '../utils/capacitorBridge';

export interface TabSettingsProps {
  settings: AppSettings;
  apiKeyConfig: ApiKeyManagerConfig;
  googleUser: GoogleUserProfile | null;
  bridgeStatus: NativeBridgeStatus;
  localBackups: LocalBackupFileEntry[];
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpdateApiConfig: (next: ApiKeyManagerConfig) => void;
  onAddApiSlot: (provider: AiProviderType) => void;
  onUpdateApiSlot: (slotId: string, patch: Record<string, unknown>) => void;
  onRemoveApiSlot: (slotId: string) => void;
  onResetApiStatuses: () => void;
  onPasteApiKey: (slotId: string) => Promise<void> | void;
  onOpenFreeKeyPage: (provider: AiProviderType) => Promise<void> | void;
  onPreviewVoice: (persona: VoicePersonaId) => void;
  onScanApps: () => Promise<void> | void;
  onToggleGpsSync: () => Promise<void> | void;
  onSignInGoogle: (preferredEmail?: string) => Promise<unknown> | void;
  onSignOutGoogle: () => Promise<void> | void;
  onBackupNow: () => unknown;
  onShowToast: (msg: string) => void;
}

export default function TabSettings({
  settings,
  apiKeyConfig,
  googleUser,
  bridgeStatus,
  localBackups,
  onUpdateSettings,
  onUpdateApiConfig,
  onAddApiSlot,
  onUpdateApiSlot,
  onRemoveApiSlot,
  onResetApiStatuses,
  onPasteApiKey,
  onOpenFreeKeyPage,
  onPreviewVoice,
  onScanApps,
  onToggleGpsSync,
  onSignInGoogle,
  onSignOutGoogle,
  onBackupNow,
  onShowToast,
}: TabSettingsProps) {
  const [downloadedVoices, setDownloadedVoices] = useState<VoicePersonaId[]>(() =>
    getPersistedDownloadedVoices()
  );
  const [busyVoiceId, setBusyVoiceId] = useState<string | null>(null);
  const [testingSlotId, setTestingSlotId] = useState<string | null>(null);
  const [testResultMap, setTestResultMap] = useState<
    Record<string, { ok: boolean; message: string }>
  >({});
  const [newProviderChoice, setNewProviderChoice] = useState<AiProviderType>('gemini');
  const [appFilter, setAppFilter] = useState<'all' | 'selected' | 'user' | 'system'>('all');
  const [scanningApps, setScanningApps] = useState<boolean>(false);
  const [googleEmailInput, setGoogleEmailInput] = useState<string>(
    settings.googleAccountEmail || googleUser?.email || ''
  );
  const [googleAuthErrorMsg, setGoogleAuthErrorMsg] = useState<string>('');
  const [signingInGoogle, setSigningInGoogle] = useState<boolean>(false);

  const health = getSlotHealthSummary(apiKeyConfig);

  // Lỗi #14: Chọn & Nghe thử / Tải về & Nghe hoạt động rõ ràng, có phản hồi ngay
  const handleSelectAndPreviewVoice = async (persona: VoicePersonaId) => {
    setBusyVoiceId(`preview_${persona}`);
    try {
      await selectVoicePersona(persona);
      onUpdateSettings({ voicePersona: persona });
      const res = await previewVoicePersona(persona, settings.voiceVolume);
      onShowToast(res.message);
      onPreviewVoice(persona);
    } finally {
      setBusyVoiceId(null);
    }
  };

  const handleDownloadAndPreviewVoice = async (persona: VoicePersonaId) => {
    setBusyVoiceId(`download_${persona}`);
    try {
      const res = await downloadAndPreviewVoicePersona(persona, settings.voiceVolume);
      setDownloadedVoices(getPersistedDownloadedVoices());
      onUpdateSettings({ voicePersona: persona });
      onShowToast(res.message);
    } finally {
      setBusyVoiceId(null);
    }
  };

  const handleTestApiSlot = async (slotId: string) => {
    const target = apiKeyConfig.slots.find((s) => s.id === slotId);
    if (!target) return;
    setTestingSlotId(slotId);
    try {
      const res = await testSingleApiKeySlot(target);
      setTestResultMap((prev) => ({
        ...prev,
        [slotId]: { ok: res.ok, message: res.message },
      }));
      onShowToast(res.message);
    } finally {
      setTestingSlotId(null);
    }
  };

  const handleTriggerGoogleLogin = async () => {
    setSigningInGoogle(true);
    setGoogleAuthErrorMsg('');
    try {
      const res = await signInWithGoogleAccount({
        preferredEmail: googleEmailInput.trim() || undefined,
        projectId: settings.firebaseProjectId,
      });
      if (res.success && res.user) {
        await onSignInGoogle(res.user.email);
      } else {
        const diag = diagnoseGoogleAuthError(res.errorMessage || res.errorCode);
        setGoogleAuthErrorMsg(diag.userMessage);
        onShowToast(diag.userMessage);
      }
    } finally {
      setSigningInGoogle(false);
    }
  };

  const handleRunScanApps = async () => {
    setScanningApps(true);
    try {
      await onScanApps();
    } finally {
      setScanningApps(false);
    }
  };

  const filteredApps = (settings.monitoredApps || []).filter((app) => {
    if (appFilter === 'selected') return Boolean(app.selected);
    if (appFilter === 'user') return !app.isSystem;
    if (appFilter === 'system') return Boolean(app.isSystem);
    return true;
  });

  const toggleAppSelection = (packageName: string) => {
    const nextApps = (settings.monitoredApps || []).map((a) =>
      a.packageName === packageName ? { ...a, selected: !a.selected } : a
    );
    onUpdateSettings({ monitoredApps: nextApps });
  };

  return (
    <div className="space-y-4">
      {/* 1. Thông tin cửa hàng & trạng thái hệ thống */}
      <section className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-sky-300">Thông tin cửa hàng & thiết bị</h2>
            <p className="text-xs text-slate-400">
              Cấu hình thông tin in hóa đơn, định vị GPS và trạng thái kết nối.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
              bridgeStatus.networkOnline
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
            }`}
          >
            {bridgeStatus.networkOnline
              ? `Mạng ổn định (${bridgeStatus.networkType})`
              : 'Mất kết nối mạng'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Tên thương hiệu / cửa hàng</label>
            <input
              type="text"
              value={settings.shopName || ''}
              onChange={(e) => onUpdateSettings({ shopName: e.target.value })}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Số điện thoại liên hệ</label>
            <input
              type="text"
              value={settings.shopPhone || ''}
              onChange={(e) => onUpdateSettings({ shopPhone: e.target.value })}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Địa chỉ xưởng / cửa hàng</label>
            <input
              type="text"
              value={settings.shopAddress || ''}
              onChange={(e) => onUpdateSettings({ shopAddress: e.target.value })}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800">
          <div className="text-xs text-slate-300">
            GPS thiết bị:{' '}
            <strong className={bridgeStatus.gpsEnabled ? 'text-emerald-300' : 'text-amber-300'}>
              {bridgeStatus.gpsEnabled ? 'Đang bật' : 'Chưa bật / Chờ đồng bộ'}
            </strong>
          </div>
          <button
            type="button"
            onClick={() => void onToggleGpsSync()}
            className="px-3 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-semibold"
          >
            Bật / Đồng bộ GPS & Quick Settings
          </button>
        </div>
      </section>

      {/* 2. Bộ thẻ API thông minh tự chuyển đổi (Lỗi #12 - đã xóa dòng trùng) */}
      <section className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-sky-300">
              Bộ thẻ API thông minh (Tự chuyển đổi khi lỗi/hết hạn)
            </h2>
            <p className="text-xs text-slate-400">
              Khả dụng: {health.activeSlots}/{health.totalSlots} thẻ • Chờ hồi phục:{' '}
              {health.cooldownSlots} • Lỗi: {health.errorSlots}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              value={apiKeyConfig.routingMode}
              onChange={(e) =>
                onUpdateApiConfig({
                  ...apiKeyConfig,
                  routingMode: e.target.value === 'round_robin' ? 'round_robin' : 'priority',
                })
              }
              className="rounded-xl bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="priority">Ưu tiên theo thứ tự</option>
              <option value="round_robin">Xoay vòng đều</option>
            </select>
            <button
              type="button"
              onClick={onResetApiStatuses}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
            >
              Đặt lại trạng thái
            </button>
          </div>
        </div>

        {/* Thanh thêm thẻ API mới */}
        <div className="flex flex-wrap items-center gap-2 bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
          <select
            value={newProviderChoice}
            onChange={(e) => setNewProviderChoice(e.target.value as AiProviderType)}
            className="rounded-xl bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-slate-100 flex-1 min-w-[160px]"
          >
            {(Object.keys(PROVIDER_PRESETS) as AiProviderType[]).map((p) => (
              <option key={p} value={p}>
                {PROVIDER_PRESETS[p].label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onAddApiSlot(newProviderChoice)}
            className="px-3 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold"
          >
            + Thêm thẻ API
          </button>
          <button
            type="button"
            onClick={() => void onOpenFreeKeyPage(newProviderChoice)}
            className="px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-semibold"
          >
            {PROVIDER_PRESETS[newProviderChoice].getKeyLabel}
          </button>
        </div>

        {/* Danh sách các thẻ API */}
        <div className="space-y-2.5">
          {apiKeyConfig.slots.map((slot) => {
            const preset = PROVIDER_PRESETS[slot.provider] || PROVIDER_PRESETS.gemini;
            const testInfo = testResultMap[slot.id];

            return (
              <div
                key={slot.id}
                className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={slot.enabled}
                      onChange={(e) => onUpdateApiSlot(slot.id, { enabled: e.target.checked })}
                      className="rounded accent-sky-400"
                    />
                    <input
                      type="text"
                      value={slot.label}
                      onChange={(e) => onUpdateApiSlot(slot.id, { label: e.target.value })}
                      className="bg-transparent border-b border-slate-800 focus:border-sky-400 text-xs font-bold text-slate-100 px-1 py-0.5"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        slot.status === 'active'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : slot.status === 'cooldown'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {slot.status === 'active'
                        ? 'Hoạt động'
                        : slot.status === 'cooldown'
                          ? 'Tạm nghỉ chuyển thẻ'
                          : 'Cần kiểm tra Key'}
                    </span>
                    {apiKeyConfig.slots.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onRemoveApiSlot(slot.id)}
                        className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-300 text-[11px]"
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Nhà cung cấp</label>
                    <select
                      value={slot.provider}
                      onChange={(e) =>
                        onUpdateApiSlot(slot.id, { provider: e.target.value as AiProviderType })
                      }
                      className="w-full rounded-xl bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                    >
                      {(Object.keys(PROVIDER_PRESETS) as AiProviderType[]).map((p) => (
                        <option key={p} value={p}>
                          {PROVIDER_PRESETS[p].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Model</label>
                    <input
                      type="text"
                      value={slot.model}
                      onChange={(e) => onUpdateApiSlot(slot.id, { model: e.target.value })}
                      placeholder={preset.defaultModel}
                      className="w-full rounded-xl bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] text-slate-400">
                      API Key ({maskApiKey(slot.apiKey)})
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void onPasteApiKey(slot.id)}
                        className="px-2 py-0.5 rounded-lg bg-sky-500/20 border border-sky-400/30 text-sky-200 text-[11px] font-medium"
                      >
                        Dán Key
                      </button>
                      <button
                        type="button"
                        onClick={() => void onOpenFreeKeyPage(slot.provider)}
                        className="px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-[11px] font-medium"
                      >
                        Lấy Key miễn phí
                      </button>
                    </div>
                  </div>
                  <input
                    type="password"
                    value={slot.apiKey}
                    onChange={(e) => onUpdateApiSlot(slot.id, { apiKey: e.target.value.trim() })}
                    placeholder={preset.keyPlaceholder}
                    className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-100"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={testingSlotId === slot.id}
                    onClick={() => void handleTestApiSlot(slot.id)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-semibold"
                  >
                    {testingSlotId === slot.id ? 'Đang kiểm tra...' : 'Lưu & Kiểm tra kết nối'}
                  </button>
                  <span className="text-[11px] text-slate-400">
                    Thành công: {slot.successCount || 0} • Lỗi: {slot.failCount || 0}
                  </span>
                </div>

                {testInfo && (
                  <p
                    className={`text-[11px] px-2.5 py-1.5 rounded-lg ${
                      testInfo.ok
                        ? 'bg-emerald-500/10 text-emerald-300'
                        : 'bg-rose-500/10 text-rose-300'
                    }`}
                  >
                    {testInfo.message}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Giọng đọc TTS & Tải/Nghe thử (Lỗi #14) */}
      <section className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-sky-300">Giọng đọc TTS & Tải / Nghe thử</h2>
            <p className="text-xs text-slate-400">
              Chọn giọng đọc, nghe thử trực tiếp hoặc tải/kích hoạt gói giọng nói.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void openSystemTtsSettings()}
            className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
          >
            Cài đặt giọng nói máy
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Âm lượng giọng đọc: {settings.voiceVolume ?? 90}%
            </label>
            <input
              type="range"
              min={10}
              max={100}
              value={settings.voiceVolume ?? 90}
              onChange={(e) => onUpdateSettings({ voiceVolume: Number(e.target.value) })}
              className="w-full accent-sky-400"
            />
          </div>
          <div className="flex items-center gap-3 pt-4">
            <label className="flex items-center gap-1.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={Boolean(settings.readNotificationsAloud)}
                onChange={(e) => onUpdateSettings({ readNotificationsAloud: e.target.checked })}
                className="accent-sky-400"
              />
              Tự đọc thông báo mới
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={Boolean(settings.repeatNotifications)}
                onChange={(e) => onUpdateSettings({ repeatNotifications: e.target.checked })}
                className="accent-sky-400"
              />
              Lặp lại thông báo
            </label>
          </div>
        </div>

        <div className="space-y-2">
          {VOICE_OPTIONS.map((opt) => {
            const isSelected = settings.voicePersona === opt.id;
            const isDownloaded = downloadedVoices.includes(opt.id);
            const isPreviewBusy = busyVoiceId === `preview_${opt.id}`;
            const isDownloadBusy = busyVoiceId === `download_${opt.id}`;

            return (
              <div
                key={opt.id}
                className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                  isSelected
                    ? 'bg-sky-950/30 border-sky-400/50'
                    : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-100">{opt.label}</span>
                    {isSelected && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500 text-slate-950">
                        Đang chọn
                      </span>
                    )}
                    {isDownloaded && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-300">
                        Đã sẵn sàng
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">{opt.description}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isPreviewBusy}
                    onClick={() => void handleSelectAndPreviewVoice(opt.id)}
                    className="px-2.5 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-semibold"
                  >
                    {isPreviewBusy ? 'Đang phát...' : 'Chọn & Nghe thử'}
                  </button>
                  <button
                    type="button"
                    disabled={isDownloadBusy}
                    onClick={() => void handleDownloadAndPreviewVoice(opt.id)}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-semibold"
                  >
                    {isDownloadBusy ? 'Đang tải...' : 'Tải về & Nghe'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Quét ứng dụng & icon app (Lỗi #11) */}
      <section className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-sky-300">
              Ứng dụng theo dõi & Quét icon app ({(settings.monitoredApps || []).length})
            </h2>
            <p className="text-xs text-slate-400">
              Quét ứng dụng cài đặt & hệ thống kèm biểu tượng từng app để lọc đọc thông báo.
            </p>
          </div>
          <button
            type="button"
            disabled={scanningApps}
            onClick={() => void handleRunScanApps()}
            className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold"
          >
            {scanningApps ? 'Đang quét app...' : 'Quét app & icon'}
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'selected', label: 'Đang bật' },
              { id: 'user', label: 'App cài đặt' },
              { id: 'system', label: 'App hệ thống' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAppFilter(tab.id)}
              className={`px-2.5 py-1 rounded-xl text-xs font-semibold shrink-0 ${
                appFilter === tab.id
                  ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                  : 'bg-slate-950 text-slate-400 border border-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
          {filteredApps.map((app) => (
            <label
              key={app.packageName}
              className="flex items-center justify-between gap-2.5 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {app.iconUrl ? (
                  <img
                    src={app.iconUrl}
                    alt={app.name}
                    className="w-7 h-7 rounded-lg object-contain bg-slate-900 shrink-0"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-xs font-bold text-sky-300 shrink-0">
                    {(app.name || app.packageName).charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100 truncate">{app.name}</div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {app.packageName} {app.isSystem ? '• Hệ thống' : '• Cài đặt'}
                  </div>
                </div>
              </div>

              <input
                type="checkbox"
                checked={Boolean(app.selected)}
                onChange={() => toggleAppSelection(app.packageName)}
                className="accent-sky-400 shrink-0"
              />
            </label>
          ))}
        </div>
      </section>

      {/* 5. Đăng nhập Google & Sao lưu dữ liệu (Lỗi #3 & #9) */}
      <section className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-sky-300">Tài khoản Google & Sao lưu bộ nhớ</h2>
          <p className="text-xs text-slate-400">
            Kết nối Google an toàn không phụ thuộc trang lỗi firebaseapp.com và lưu bản sao lưu cục bộ.
          </p>
        </div>

        {googleUser ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-950/25 border border-emerald-500/30 p-3">
            <div>
              <div className="text-xs font-bold text-emerald-300">{googleUser.displayName}</div>
              <div className="text-[11px] text-slate-300">{googleUser.email}</div>
            </div>
            <button
              type="button"
              onClick={() => void onSignOutGoogle()}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              Đăng xuất
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                value={googleEmailInput}
                onChange={(e) => setGoogleEmailInput(e.target.value)}
                placeholder="Email Google (ví dụ: tranviluong8800@gmail.com)"
                className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100"
              />
              <button
                type="button"
                disabled={signingInGoogle}
                onClick={() => void handleTriggerGoogleLogin()}
                className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold"
              >
                {signingInGoogle ? 'Đang kết nối...' : 'Đăng nhập Google'}
              </button>
            </div>
            {googleAuthErrorMsg && (
              <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
                {googleAuthErrorMsg}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
          <div className="text-xs text-slate-300">
            Bản sao lưu cục bộ: <strong>{localBackups.length}</strong> file
          </div>
          <button
            type="button"
            onClick={() => {
              onBackupNow();
            }}
            className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-semibold"
          >
            Sao lưu ngay
          </button>
        </div>
      </section>
    </div>
  );
}
