import { Capacitor } from '@capacitor/core';
import { VoicePersonaId } from '../types/app';

export interface VoiceOptionItem {
  id: VoicePersonaId;
  label: string;
  shortLabel: string;
  description: string;
  accentLabel: string;
  lang: string;
  fallbackLangs: string[];
  pitch: number;
  rate: number;
  volumeScale: number;
  sampleText: string;
  orderSampleText: string;
  notificationSampleText: string;
  weatherSampleText: string;
  preferredNameHints: string[];
  badgeColor?: string;
}

export const VOICE_OPTIONS: VoiceOptionItem[] = [
  {
    id: 'gentle_girl',
    label: 'Nữ miền Nam dịu dàng',
    shortLabel: 'Nữ Nam',
    description: 'Giọng nữ nhẹ nhàng, dễ nghe khi đọc đơn hàng, khách hàng và thông báo.',
    accentLabel: 'Miền Nam',
    lang: 'vi-VN',
    fallbackLangs: ['vi', 'vi-VN'],
    pitch: 1.08,
    rate: 0.98,
    volumeScale: 1.0,
    sampleText: 'Dạ chào anh Lương, giọng đọc nữ miền Nam dịu dàng của Vĩ Lương Business đang hoạt động mượt mà nha.',
    orderSampleText: 'Đơn hàng mới của khách đã được lưu thành công, anh kiểm tra lại giúp em nhé.',
    notificationSampleText: 'Có thông báo mới gửi tới anh Lương nè, bấm nghe thử là rõ liền.',
    weatherSampleText: 'Hôm nay trời mát mẻ, gió nhẹ, thuận tiện cho anh đi giao máy và làm việc.',
    preferredNameHints: ['vi-vn', 'vietnam', 'female', 'nu', 'nam', 'linh', 'mai', 'lan'],
  },
  {
    id: 'northern_standard',
    label: 'Nữ miền Bắc chuẩn',
    shortLabel: 'Nữ Bắc',
    description: 'Giọng đọc rõ ràng, mạch lạc, phù hợp đọc số dư, hóa đơn, báo cáo và thời tiết.',
    accentLabel: 'Miền Bắc',
    lang: 'vi-VN',
    fallbackLangs: ['vi', 'vi-VN'],
    pitch: 1.02,
    rate: 1.0,
    volumeScale: 1.0,
    sampleText: 'Xin chào anh Lương. Giọng đọc nữ miền Bắc chuẩn của hệ thống trợ lý đã sẵn sàng phục vụ.',
    orderSampleText: 'Đã ghi nhận thông tin đơn hàng và cập nhật công nợ khách hàng đầy đủ.',
    notificationSampleText: 'Hệ thống vừa tiếp nhận thông báo mới và đưa vào hàng đợi đọc thành tiếng.',
    weatherSampleText: 'Cập nhật dự báo thời tiết hiện tại: nhiệt độ ổn định, có thể có mưa rào cục bộ về chiều.',
    preferredNameHints: ['vi-vn', 'vietnam', 'standard', 'bac', 'hanoi', 'minh', 'thu'],
  },
  {
    id: 'deep_male',
    label: 'Nam trầm ấm',
    shortLabel: 'Nam Trầm',
    description: 'Giọng nam chững chạc, âm vực trầm ổn định khi đọc lịch giao máy, bảo hành và cảnh báo.',
    accentLabel: 'Nam Trầm',
    lang: 'vi-VN',
    fallbackLangs: ['vi', 'vi-VN'],
    pitch: 0.86,
    rate: 0.97,
    volumeScale: 1.04,
    sampleText: 'Chào anh Lương. Giọng nam trầm ấm đã sẵn sàng đọc rõ từng thông tin đơn hàng và cảnh báo.',
    orderSampleText: 'Xác nhận đơn hàng đã lưu vào sổ, nhớ kiểm tra ngày giao và thời hạn bảo hành.',
    notificationSampleText: 'Có biến động thông báo mới trên điện thoại, đang tiến hành đọc lần lượt.',
    weatherSampleText: 'Bản tin thời tiết: chú ý độ ẩm và gió giật nhẹ khi di chuyển ngoài trời.',
    preferredNameHints: ['vi-vn', 'vietnam', 'male', 'nam', 'man', 'tung', 'hung', 'duc'],
  },
  {
    id: 'stephen_chow',
    label: 'Hài hước kiểu Châu Tinh Trì',
    shortLabel: 'Châu Tinh Trì',
    description: 'Nhịp điệu nhanh, vui tươi, tạo điểm nhấn hài hước khi nhắc việc và báo tin.',
    accentLabel: 'Vui Nhộn',
    lang: 'vi-VN',
    fallbackLangs: ['vi', 'vi-VN', 'zh-HK', 'en-US'],
    pitch: 1.16,
    rate: 1.12,
    volumeScale: 1.05,
    sampleText: 'Alo alo, tiền về hay tin nhắn tới rồi đại ca Lương ơi, bật loa nghe rõ trả lời liền!',
    orderSampleText: 'Kèo thơm tới rồi đại ca ơi, đơn hàng đã vô sổ gọn gàng, không thiếu một xu!',
    notificationSampleText: 'Ting ting, có tin nóng vừa rớt xuống thông báo, nghe ngay kẻo lỡ!',
    weatherSampleText: 'Báo cáo thời tiết khẩn cấp cho đại ca: ra đường nhớ mang đồ che mưa nắng đầy đủ nha!',
    preferredNameHints: ['vi-vn', 'vietnam', 'stephen', 'chow', 'cantonese', 'zh-hk', 'en-us'],
  },
  {
    id: 'kid_cheerful',
    label: 'Thiếu nhi lanh lợi',
    shortLabel: 'Thiếu Nhi',
    description: 'Giọng cao, tươi sáng, nghe vui tai, lanh lợi và dễ chú ý.',
    accentLabel: 'Lanh Lợi',
    lang: 'vi-VN',
    fallbackLangs: ['vi', 'vi-VN'],
    pitch: 1.28,
    rate: 1.06,
    volumeScale: 1.03,
    sampleText: 'Dạ có thông báo mới gửi tới anh Lương nè, bấm nghe thử liền nha, vui ơi là vui luôn!',
    orderSampleText: 'Hihi, đơn hàng mới được lưu xinh xắn vào hệ thống rồi nha anh Lương!',
    notificationSampleText: 'Có thông báo mới tinh vừa tới nè, em đọc liền cho anh nghe nha!',
    weatherSampleText: 'Thời tiết hôm nay có nắng nhẹ xen kẽ gió mát, anh nhớ giữ sức khỏe nha!',
    preferredNameHints: ['vi-vn', 'vietnam', 'child', 'kid', 'junior', 'girl', 'boy'],
  },
];

export interface SpeakOptions {
  persona?: VoicePersonaId;
  volume?: number; // 0..100
  rate?: number;
  pitch?: number;
  lang?: string;
  queueMode?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (err: unknown) => void;
}

export interface VoiceActionResult {
  ok: boolean;
  persona: VoicePersonaId;
  downloaded: boolean;
  played: boolean;
  message: string;
}

interface QueuedSpeechTask {
  id: string;
  text: string;
  options: SpeakOptions;
  resolve: () => void;
}

const PERSONA_PRESETS: Record<
  VoicePersonaId,
  { pitch: number; rate: number; lang: string; volumeScale: number }
> = {
  gentle_girl: { pitch: 1.08, rate: 0.98, lang: 'vi-VN', volumeScale: 1.0 },
  northern_standard: { pitch: 1.02, rate: 1.0, lang: 'vi-VN', volumeScale: 1.0 },
  deep_male: { pitch: 0.86, rate: 0.97, lang: 'vi-VN', volumeScale: 1.04 },
  stephen_chow: { pitch: 1.16, rate: 1.12, lang: 'vi-VN', volumeScale: 1.05 },
  kid_cheerful: { pitch: 1.28, rate: 1.06, lang: 'vi-VN', volumeScale: 1.03 },
};

const DOWNLOADED_VOICES_STORAGE_KEY = 'vl_downloaded_voices_v1';
const SELECTED_VOICE_STORAGE_KEY = 'vl_selected_voice_persona_v1';

let activeUtterance: SpeechSynthesisUtterance | null = null;
let fallbackTimer: number | null = null;
let isSpeakingNow = false;
let voicesCache: SpeechSynthesisVoice[] = [];
const speechQueue: QueuedSpeechTask[] = [];
let isProcessingQueue = false;

function clearFallbackTimer(): void {
  if (fallbackTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(fallbackTimer);
    fallbackTimer = null;
  }
}

function getViLuongBridge(): Record<string, unknown> | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const cap = w.Capacitor as Record<string, unknown> | undefined;
  const plugins = cap?.Plugins as Record<string, unknown> | undefined;
  const bridge =
    (plugins?.ViLuongBridge as Record<string, unknown> | undefined) ||
    (w.ViLuongBridge as Record<string, unknown> | undefined) ||
    null;
  return bridge;
}

function sanitizeTextForSpeech(rawText: string): string {
  if (!rawText) return '';
  return rawText
    .replace(/https?:\/\/\S+/gi, ' liên kết ')
    .replace(/[#*_`~>|]+/g, ' ')
    .replace(/\b(vnd|đ)\b/gi, ' đồng ')
    .replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

export function refreshAvailableVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return voicesCache;
  }
  try {
    const list = window.speechSynthesis.getVoices();
    if (Array.isArray(list) && list.length > 0) {
      voicesCache = list;
    }
  } catch {
    // Ignore getVoices error
  }
  return voicesCache;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshAvailableVoices();
  try {
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', () => {
        refreshAvailableVoices();
      });
    } else {
      window.speechSynthesis.onvoiceschanged = () => {
        refreshAvailableVoices();
      };
    }
  } catch {
    // Ignore listener attach error
  }
}

export function getVoiceOptionById(persona: VoicePersonaId): VoiceOptionItem {
  return VOICE_OPTIONS.find((v) => v.id === persona) || VOICE_OPTIONS[0];
}

export function getSavedVoicePersona(): VoicePersonaId {
  if (typeof window === 'undefined') return 'gentle_girl';
  try {
    const saved = window.localStorage.getItem(SELECTED_VOICE_STORAGE_KEY) as VoicePersonaId | null;
    if (saved && VOICE_OPTIONS.some((v) => v.id === saved)) {
      return saved;
    }
  } catch {
    // Ignore storage error
  }
  return 'gentle_girl';
}

export function setSavedVoicePersona(persona: VoicePersonaId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SELECTED_VOICE_STORAGE_KEY, persona);
  } catch {
    // Ignore storage error
  }
}

export function getPersistedDownloadedVoices(): VoicePersonaId[] {
  const base: VoicePersonaId[] = ['gentle_girl', 'northern_standard'];
  if (typeof window === 'undefined') return base;
  try {
    const raw = window.localStorage.getItem(DOWNLOADED_VOICES_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const valid = parsed.filter((item): item is VoicePersonaId =>
        VOICE_OPTIONS.some((opt) => opt.id === item)
      );
      return Array.from(new Set([...base, ...valid]));
    }
  } catch {
    // Ignore storage parse error
  }
  return base;
}

export function persistDownloadedVoice(persona: VoicePersonaId): VoicePersonaId[] {
  const current = getPersistedDownloadedVoices();
  const next = Array.from(new Set([...current, persona]));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DOWNLOADED_VOICES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  }
  return next;
}

function findMatchingBrowserVoice(persona: VoicePersonaId): SpeechSynthesisVoice | null {
  const voices = refreshAvailableVoices();
  if (!voices || voices.length === 0) return null;

  const viVoices = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('vi'));
  const pool = viVoices.length > 0 ? viVoices : voices;
  const option = getVoiceOptionById(persona);

  for (const hint of option.preferredNameHints) {
    const h = hint.toLowerCase();
    const matched = pool.find((v) => `${v.name} ${v.lang}`.toLowerCase().includes(h));
    if (matched) return matched;
  }

  return viVoices[0] || voices[0] || null;
}

export function isSpeaking(): boolean {
  return isSpeakingNow;
}

export function getSpeechQueueLength(): number {
  return speechQueue.length + (isSpeakingNow ? 1 : 0);
}

export function clearSpeechQueue(): void {
  while (speechQueue.length > 0) {
    const task = speechQueue.shift();
    if (task) {
      try {
        task.options.onEnd?.();
      } catch {
        // Ignore callback error
      }
      task.resolve();
    }
  }
  isProcessingQueue = false;
}

export function stopSpeaking(): void {
  clearFallbackTimer();
  clearSpeechQueue();
  activeUtterance = null;
  isSpeakingNow = false;

  try {
    const bridge = getViLuongBridge();
    if (bridge) {
      const stopFn =
        (bridge.stopSpeak as (() => unknown) | undefined) ||
        (bridge.stopSpeaking as (() => unknown) | undefined) ||
        (bridge.stopTts as (() => unknown) | undefined);
      if (typeof stopFn === 'function') {
        stopFn.call(bridge);
      }
    }
  } catch {
    // Ignore bridge stop error
  }

  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // Ignore speechSynthesis cancel error
  }
}

async function callNativeBridgeSpeak(
  bridge: Record<string, unknown>,
  payload: {
    text: string;
    lang: string;
    pitch: number;
    rate: number;
    volume: number;
    persona: VoicePersonaId;
  }
): Promise<boolean> {
  const candidates = ['speak', 'speakText', 'ttsSpeak', 'playTts'];
  for (const fnName of candidates) {
    const fn = bridge[fnName];
    if (typeof fn === 'function') {
      await Promise.resolve((fn as (args: Record<string, unknown>) => unknown).call(bridge, payload));
      return true;
    }
  }
  return false;
}

function speakSingleImmediate(text: string, options: SpeakOptions = {}): Promise<void> {
  const cleanText = sanitizeTextForSpeech(text);
  if (!cleanText) {
    options.onEnd?.();
    return Promise.resolve();
  }

  const persona: VoicePersonaId = options.persona || getSavedVoicePersona();
  const preset = PERSONA_PRESETS[persona] || PERSONA_PRESETS.gentle_girl;
  const baseVolume = Math.max(0, Math.min(1, (options.volume ?? 90) / 100));
  const normalizedVolume = Math.max(0.05, Math.min(1, baseVolume * preset.volumeScale));
  const rate = Math.max(0.5, Math.min(2.0, options.rate ?? preset.rate));
  const pitch = Math.max(0.4, Math.min(2.0, options.pitch ?? preset.pitch));
  const lang = options.lang || preset.lang;

  stopSpeaking();
  isSpeakingNow = true;

  return new Promise<void>((resolve) => {
    let settled = false;
    let started = false;

    const notifyStartOnce = () => {
      if (!started) {
        started = true;
        isSpeakingNow = true;
        options.onStart?.();
      }
    };

    const finish = (isErr?: boolean, err?: unknown) => {
      if (settled) return;
      settled = true;
      clearFallbackTimer();
      activeUtterance = null;
      isSpeakingNow = false;
      if (isErr) {
        options.onError?.(err);
      } else {
        options.onEnd?.();
      }
      resolve();
    };

    const runWebFallback = () => {
      speakWithWebSpeech(
        cleanText,
        lang,
        pitch,
        rate,
        normalizedVolume,
        persona,
        notifyStartOnce,
        finish
      );
    };

    try {
      const bridge = getViLuongBridge();
      if (Capacitor.isNativePlatform() && bridge) {
        notifyStartOnce();
        const estimatedMs = Math.max(2400, Math.min(30000, cleanText.length * 85));
        fallbackTimer = window.setTimeout(() => finish(false), estimatedMs);

        callNativeBridgeSpeak(bridge, {
          text: cleanText,
          lang,
          pitch,
          rate,
          volume: normalizedVolume,
          persona,
        })
          .then((handled) => {
            if (handled) {
              finish(false);
            } else {
              clearFallbackTimer();
              runWebFallback();
            }
          })
          .catch(() => {
            clearFallbackTimer();
            runWebFallback();
          });
        return;
      }
    } catch {
      // Fallback to Web Speech API
    }

    runWebFallback();
  });
}

function speakWithWebSpeech(
  text: string,
  lang: string,
  pitch: number,
  rate: number,
  volume: number,
  persona: VoicePersonaId,
  notifyStartOnce: () => void,
  finish: (isErr?: boolean, err?: unknown) => void
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    notifyStartOnce();
    finish(false);
    return;
  }

  try {
    refreshAvailableVoices();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.pitch = pitch;
    utterance.rate = rate;
    utterance.volume = volume;

    const matchedVoice = findMatchingBrowserVoice(persona);
    if (matchedVoice) {
      utterance.voice = matchedVoice;
      if (matchedVoice.lang) {
        utterance.lang = matchedVoice.lang;
      }
    }

    const estimatedMs = Math.max(2600, Math.min(30000, text.length * 90));
    fallbackTimer = window.setTimeout(() => {
      finish(false);
    }, estimatedMs);

    utterance.onstart = () => {
      notifyStartOnce();
    };

    utterance.onend = () => {
      finish(false);
    };

    utterance.onerror = (ev) => {
      const errName = (ev as SpeechSynthesisErrorEvent)?.error || '';
      if (errName === 'interrupted' || errName === 'canceled') {
        finish(false);
      } else {
        finish(true, ev);
      }
    };

    activeUtterance = utterance;
    notifyStartOnce();
    window.speechSynthesis.speak(utterance);
  } catch (err) {
    finish(true, err);
  }
}

async function drainSpeechQueue(): Promise<void> {
  if (isProcessingQueue) return;
  isProcessingQueue = true;

  try {
    while (speechQueue.length > 0) {
      const nextTask = speechQueue.shift();
      if (!nextTask) break;
      try {
        await speakSingleImmediate(nextTask.text, nextTask.options);
      } catch {
        // Continue next item in queue
      }
      nextTask.resolve();
    }
  } finally {
    isProcessingQueue = false;
  }
}

export function speakText(text: string, options: SpeakOptions = {}): Promise<void> {
  if (options.queueMode) {
    return new Promise<void>((resolve) => {
      speechQueue.push({
        id: `tts_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        text,
        options,
        resolve,
      });
      void drainSpeechQueue();
    });
  }
  return speakSingleImmediate(text, options);
}

export async function speakRepeatedly(
  text: string,
  repeatCount: number,
  options: SpeakOptions = {},
  delayBetweenMs: number = 450
): Promise<void> {
  const total = Math.max(1, Math.min(50, Math.floor(repeatCount || 1)));
  const clean = sanitizeTextForSpeech(text);
  if (!clean) {
    options.onEnd?.();
    return;
  }

  options.onStart?.();
  try {
    for (let i = 0; i < total; i++) {
      await speakSingleImmediate(clean, {
        ...options,
        onStart: undefined,
        onEnd: undefined,
      });
      if (i < total - 1 && delayBetweenMs > 0) {
        await new Promise<void>((r) => window.setTimeout(r, delayBetweenMs));
      }
    }
    options.onEnd?.();
  } catch (err) {
    options.onError?.(err);
  }
}

export async function selectVoicePersona(persona: VoicePersonaId): Promise<VoiceOptionItem> {
  const option = getVoiceOptionById(persona);
  setSavedVoicePersona(option.id);
  refreshAvailableVoices();

  try {
    const bridge = getViLuongBridge();
    if (Capacitor.isNativePlatform() && bridge) {
      const fn =
        (bridge.setVoicePersona as ((args: Record<string, unknown>) => unknown) | undefined) ||
        (bridge.selectVoice as ((args: Record<string, unknown>) => unknown) | undefined);
      if (typeof fn === 'function') {
        await Promise.resolve(fn.call(bridge, { persona: option.id, lang: option.lang }));
      }
    }
  } catch {
    // Ignore native voice selection error
  }

  return option;
}

export async function previewVoicePersona(
  persona: VoicePersonaId,
  volume: number = 90,
  customText?: string
): Promise<VoiceActionResult> {
  const option = await selectVoicePersona(persona);
  const textToRead = (customText && customText.trim()) || option.sampleText;

  try {
    const bridge = getViLuongBridge();
    if (Capacitor.isNativePlatform() && bridge && typeof bridge.previewVoice === 'function') {
      await Promise.resolve(
        (bridge.previewVoice as (args: Record<string, unknown>) => unknown).call(bridge, {
          persona: option.id,
          text: textToRead,
          pitch: option.pitch,
          rate: option.rate,
          lang: option.lang,
          volume: Math.max(0.05, Math.min(1, (volume / 100) * option.volumeScale)),
        })
      );
      return {
        ok: true,
        persona: option.id,
        downloaded: getPersistedDownloadedVoices().includes(option.id),
        played: true,
        message: `Đã chọn và phát thử giọng "${option.label}".`,
      };
    }
  } catch {
    // Fallback to speakSingleImmediate
  }

  await speakSingleImmediate(textToRead, {
    persona: option.id,
    volume,
    rate: option.rate,
    pitch: option.pitch,
    lang: option.lang,
  });

  return {
    ok: true,
    persona: option.id,
    downloaded: getPersistedDownloadedVoices().includes(option.id),
    played: true,
    message: `Đã chọn và phát thử giọng "${option.label}".`,
  };
}

export async function downloadAndPreviewVoicePersona(
  persona: VoicePersonaId,
  volume: number = 90
): Promise<VoiceActionResult> {
  const option = await selectVoicePersona(persona);
  let bridgeInstalled = false;

  try {
    const bridge = getViLuongBridge();
    if (Capacitor.isNativePlatform() && bridge) {
      const installFn =
        (bridge.installOrCheckTtsVoice as ((args: Record<string, unknown>) => unknown) | undefined) ||
        (bridge.downloadVoice as ((args: Record<string, unknown>) => unknown) | undefined) ||
        (bridge.ensureTtsLanguage as ((args: Record<string, unknown>) => unknown) | undefined);

      if (typeof installFn === 'function') {
        await Promise.resolve(
          installFn.call(bridge, {
            persona: option.id,
            lang: option.lang,
            fallbackLangs: option.fallbackLangs,
          })
        );
        bridgeInstalled = true;
      }
    }
  } catch {
    bridgeInstalled = false;
  }

  const downloadedList = persistDownloadedVoice(option.id);
  const previewResult = await previewVoicePersona(option.id, volume, option.sampleText);

  return {
    ok: true,
    persona: option.id,
    downloaded: downloadedList.includes(option.id),
    played: previewResult.played,
    message: bridgeInstalled
      ? `Đã tải/kích hoạt gói giọng "${option.label}" và phát nghe thử.`
      : `Đã lưu gói giọng "${option.label}" và phát nghe thử thành công.`,
  };
}

export async function openSystemTtsSettings(): Promise<boolean> {
  try {
    const bridge = getViLuongBridge();
    if (Capacitor.isNativePlatform() && bridge) {
      const openFn =
        (bridge.openTtsSettings as (() => unknown) | undefined) ||
        (bridge.openTextToSpeechSettings as (() => unknown) | undefined);
      if (typeof openFn === 'function') {
        await Promise.resolve(openFn.call(bridge));
        return true;
      }
    }
  } catch {
    // Ignore native settings error
  }
  return false;
}
