import { setGlobalSelfAudioState } from './assistantEngine';
import { Order, VoicePersonaId } from '../types/app';

export const TEST_VOICE_PHRASE =
  'Anh nghe em nói không ạ? Em là trợ lý của anh Lương đây';
const TEST_MP3_PATH = '/assets/voice-test.mp3';
const FALLBACK_MP3_PATH = '/assets/voice-fallback.mp3';

/**
 * Formats integer VND into natural spoken Vietnamese words:
 * 5000000 -> "5 triệu", 1500000 -> "1 triệu 500 ngàn", 500000 -> "500 ngàn".
 */
export function formatVNMoneySpeech(amount: number): string {
  const safe = Math.max(0, Math.round(Number(amount) || 0));
  if (safe === 0) return '0 đồng';

  if (safe >= 1000000) {
    const millions = Math.floor(safe / 1000000);
    const remThousands = Math.round((safe % 1000000) / 1000);
    if (remThousands <= 0) {
      return `${millions} triệu`;
    }
    return `${millions} triệu ${remThousands} ngàn`;
  }

  if (safe >= 1000) {
    const thousands = Math.round(safe / 1000);
    return `${thousands} ngàn`;
  }

  return `${safe} đồng`;
}

export function formatDateVietnameseSpeech(isoDate?: string): string {
  if (!isoDate) return '';
  const todayIso = new Date().toISOString().slice(0, 10);
  const tomorrowIso = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  if (isoDate === todayIso) return 'hôm nay';
  if (isoDate === tomorrowIso) return 'ngày mai';

  const parts = isoDate.split('-');
  if (parts.length === 3) {
    return `ngày ${Number(parts[2])} tháng ${Number(parts[1])} năm ${parts[0]}`;
  }
  return isoDate;
}

/**
 * Builds spoken summary for an order, strictly skipping any empty or 0 đ fields.
 */
export function buildOrderReadBackSegments(order: Order): string[] {
  const segments: string[] = [];

  if (order.customerName?.trim()) {
    const phonePart = order.phone?.trim() ? `, số điện thoại ${order.phone.trim()}` : '';
    const addrPart = order.address?.trim() ? `, địa chỉ ${order.address.trim()}` : '';
    segments.push(`Khách hàng: ${order.customerName.trim()}${phonePart}${addrPart}.`);
  }

  if (order.productName?.trim()) {
    const warrantyPart = order.warranty?.trim() ? `, bảo hành ${order.warranty.trim()}` : '';
    segments.push(`Máy: ${order.productName.trim()}${warrantyPart}.`);
  }

  if (order.totalPrice > 0) {
    segments.push(`Tổng tiền máy: ${formatVNMoneySpeech(order.totalPrice)}.`);
  }

  if (order.shippingFee > 0) {
    segments.push(`Phí vận chuyển: ${formatVNMoneySpeech(order.shippingFee)}.`);
  }

  const depAmt = order.paymentDeposit ? order.paymentDeposit.amount : order.depositAmount;
  if (depAmt > 0) {
    const isTransfer =
      (order.paymentDeposit ? order.paymentDeposit.method : order.depositMethod) === 'transfer';
    if (isTransfer) {
      const bankName = order.paymentDeposit?.bankName || order.bankName || '';
      const stk = order.paymentDeposit?.accountNumber || order.bankAccountNumber || '';
      const owner = order.paymentDeposit?.accountName || order.bankAccountOwner || '';
      const bankSuffix = [
        bankName ? `ngân hàng ${bankName}` : '',
        stk ? `số tài khoản ${stk}` : '',
        owner ? `chủ tài khoản ${owner}` : '',
      ]
        .filter(Boolean)
        .join(', ');
      segments.push(
        `Đã cọc: ${formatVNMoneySpeech(depAmt)}, bằng chuyển khoản${bankSuffix ? `, ${bankSuffix}` : ''}.`
      );
    } else {
      segments.push(`Đã cọc: ${formatVNMoneySpeech(depAmt)}, bằng tiền mặt.`);
    }
  }

  const remAmt = order.paymentRemaining ? order.paymentRemaining.amount : order.remainingAmount;
  if (remAmt > 0) {
    const remMethod = order.paymentRemaining ? order.paymentRemaining.method : order.remainingMethod;
    if (remMethod === 'transfer') {
      const bankName = order.paymentRemaining?.bankName || order.bankName || '';
      const stk = order.paymentRemaining?.accountNumber || order.bankAccountNumber || '';
      const bankSuffix = [bankName ? `ngân hàng ${bankName}` : '', stk ? `số tài khoản ${stk}` : '']
        .filter(Boolean)
        .join(', ');
      segments.push(
        `Còn lại: ${formatVNMoneySpeech(remAmt)}, thanh toán chuyển khoản${bankSuffix ? `, ${bankSuffix}` : ''}.`
      );
    } else if (remMethod === 'cod') {
      segments.push(`Còn lại: ${formatVNMoneySpeech(remAmt)}, thu hộ COD.`);
    } else {
      segments.push(`Còn lại: ${formatVNMoneySpeech(remAmt)}, thanh toán tiền mặt.`);
    }
  }

  if (order.deliveryDate?.trim()) {
    segments.push(`Ngày giao máy: ${formatDateVietnameseSpeech(order.deliveryDate.trim())}.`);
  }

  return segments;
}

export interface VoicePersonaSpec {
  id: VoicePersonaId;
  label: string;
  description: string;
  pitch: number;
  rate: number;
  sizeLabel: string;
}

export const VOICE_PERSONAS: VoicePersonaSpec[] = [
  { id: 'gentle_girl', label: 'Cô gái dịu dàng', description: 'Nữ miền Nam ấm áp, dễ nghe', pitch: 1.08, rate: 1.0, sizeLabel: '14 MB' },
  { id: 'northern_standard', label: 'Giọng miền Bắc', description: 'Phát thanh viên rõ ràng, chuẩn mực', pitch: 1.0, rate: 1.0, sizeLabel: '16 MB' },
  { id: 'deep_male', label: 'Nam trầm ấm', description: 'Nam miền Nam trầm ổn, dứt khoát', pitch: 0.85, rate: 1.0, sizeLabel: '15 MB' },
  { id: 'stephen_chow', label: 'Châu Tinh Trì', description: 'Nhanh nhẹn, hóm hỉnh, năng lượng cao', pitch: 1.18, rate: 1.08, sizeLabel: '18 MB' },
  { id: 'kid_cheerful', label: 'Trẻ con', description: 'Giọng cao vui tươi, sinh động', pitch: 1.35, rate: 1.04, sizeLabel: '12 MB' },
];

export interface VoiceRuntimeState {
  audioUnlocked: boolean;
  speechBlocked: boolean;
  pendingBlockedText: string;
  isSpeaking: boolean;
  usingMp3Fallback: boolean;
  hasViVoice: boolean;
}

const runtimeState: VoiceRuntimeState = {
  audioUnlocked: false,
  speechBlocked: false,
  pendingBlockedText: '',
  isSpeaking: false,
  usingMp3Fallback: false,
  hasViVoice: false,
};

type VoiceListener = (state: VoiceRuntimeState) => void;
const voiceListeners = new Set<VoiceListener>();
let sharedAudioCtx: AudioContext | null = null;
let activeFallbackAudio: HTMLAudioElement | null = null;
let speechWatchdogTimer: number | null = null;
let speechCancelDelayTimer: number | null = null;
let listenersInstalled = false;
let playbackNonce = 0;

function notifyVoiceListeners() {
  const snap: VoiceRuntimeState = { ...runtimeState };
  voiceListeners.forEach((cb) => {
    try {
      cb(snap);
    } catch {
      // Ignore subscriber error
    }
  });
}

export function getVoiceRuntimeState(): VoiceRuntimeState {
  return { ...runtimeState };
}

export function subscribeVoiceRuntime(cb: VoiceListener): () => void {
  voiceListeners.add(cb);
  cb({ ...runtimeState });
  return () => {
    voiceListeners.delete(cb);
  };
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function detectViVoiceSupport() {
  if (!isSpeechSynthesisSupported()) return;
  try {
    const voices = window.speechSynthesis.getVoices?.() || [];
    const found = voices.some(
      (v) =>
        v.lang.toLowerCase().startsWith('vi') ||
        v.name.toLowerCase().includes('vietnam')
    );
    if (found !== runtimeState.hasViVoice) {
      runtimeState.hasViVoice = found;
      notifyVoiceListeners();
    }
  } catch {
    // Ignore
  }
}

function getOrCreateSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  sharedAudioCtx = new Ctx();
  return sharedAudioCtx;
}

export function stopFallbackSpeechAudio() {
  if (speechWatchdogTimer !== null) {
    window.clearTimeout(speechWatchdogTimer);
    speechWatchdogTimer = null;
  }
  if (speechCancelDelayTimer !== null) {
    window.clearTimeout(speechCancelDelayTimer);
    speechCancelDelayTimer = null;
  }
  if (activeFallbackAudio) {
    try {
      activeFallbackAudio.pause();
      activeFallbackAudio.currentTime = 0;
    } catch {
      // Ignore
    }
    activeFallbackAudio = null;
  }
}

export function stopAllSpeech() {
  playbackNonce += 1;
  stopFallbackSpeechAudio();
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
  runtimeState.isSpeaking = false;
  setGlobalSelfAudioState({ isSpeakingOutput: false });
  notifyVoiceListeners();
}

/**
 * Unlocks AudioContext + speechSynthesis voices on the user's first tap/click anywhere in the app.
 */
export function unlockAudioForSpeech(opts?: {
  speakPending?: boolean;
  speakTestPhrase?: boolean;
  volume?: number;
  persona?: VoicePersonaId;
}): boolean {
  try {
    const ctx = getOrCreateSharedAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      // Play a silent 1-sample buffer to unlock browser audio hardware in iframes / mobile webviews
      try {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Ignore silent unlock errors
      }
    }

    if (isSpeechSynthesisSupported()) {
      try {
        window.speechSynthesis.getVoices?.();
        window.speechSynthesis.resume?.();
        detectViVoiceSupport();
      } catch {
        // Ignore
      }
    }

    runtimeState.audioUnlocked = true;
    const queuedText = runtimeState.pendingBlockedText;
    runtimeState.speechBlocked = false;
    runtimeState.pendingBlockedText = '';
    notifyVoiceListeners();

    if (opts?.speakTestPhrase) {
      speakVietnamese(TEST_VOICE_PHRASE, {
        volume: opts.volume ?? 100,
        persona: opts.persona || 'northern_standard',
        enabled: true,
        forceStandard: true,
      });
    } else if (opts?.speakPending && queuedText) {
      speakVietnamese(queuedText, {
        volume: opts.volume ?? 100,
        persona: opts.persona,
        enabled: true,
        forceStandard: true,
      });
    }

    return true;
  } catch {
    return false;
  }
}

export function initVoiceUnlockListeners() {
  if (typeof window === 'undefined' || listenersInstalled) return;
  listenersInstalled = true;

  const handleFirstGesture = (ev: Event) => {
    const target = ev.target as HTMLElement | null;
    if (target?.closest?.('[data-voice-unlock-btn="true"]')) {
      return;
    }
    const shouldSpeakPending = runtimeState.speechBlocked && Boolean(runtimeState.pendingBlockedText);
    void unlockAudioForSpeech({ speakPending: shouldSpeakPending });
  };

  window.addEventListener('pointerdown', handleFirstGesture, { capture: true, passive: true });
  window.addEventListener('keydown', handleFirstGesture, { capture: true, passive: true });

  if (isSpeechSynthesisSupported()) {
    detectViVoiceSupport();
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', detectViVoiceSupport);
    } catch {
      // Ignore
    }
  }
}

function splitSpeechChunks(text: string, maxLen = 175): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const parts = clean.split(/(?<=[.!?。\n,;])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const part of parts) {
    if ((current + ' ' + part).trim().length <= maxLen) {
      current = (current + ' ' + part).trim();
    } else {
      if (current) chunks.push(current);
      if (part.length <= maxLen) {
        current = part;
      } else {
        for (let i = 0; i < part.length; i += maxLen) {
          chunks.push(part.slice(i, i + maxLen));
        }
        current = '';
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function markSpeechBlocked(text: string) {
  runtimeState.speechBlocked = true;
  runtimeState.pendingBlockedText = text;
  runtimeState.isSpeaking = false;
  setGlobalSelfAudioState({ isSpeakingOutput: false });
  notifyVoiceListeners();
}

function playSoftAudioBeepFallback(volume01: number) {
  try {
    const ctx = getOrCreateSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    gain.gain.setValueAtTime(Math.max(0.05, volume01 * 0.22), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  } catch {
    // Ignore WebAudio error
  }
}

async function playMp3AudioFallback(
  text: string,
  options: {
    volume01: number;
    nonce: number;
    onEnd?: () => void;
  }
) {
  stopFallbackSpeechAudio();
  runtimeState.usingMp3Fallback = true;
  runtimeState.isSpeaking = true;
  setGlobalSelfAudioState({ isSpeakingOutput: true });
  notifyVoiceListeners();

  const isExactTestPhrase = text.trim() === TEST_VOICE_PHRASE;
  const chunks = isExactTestPhrase ? [text] : splitSpeechChunks(text);

  const finishPlayback = () => {
    if (playbackNonce !== options.nonce) return;
    runtimeState.isSpeaking = false;
    setGlobalSelfAudioState({ isSpeakingOutput: false });
    notifyVoiceListeners();
    options.onEnd?.();
  };

  const playUrl = (url: string): Promise<'ok' | 'blocked' | 'error'> =>
    new Promise((resolve) => {
      if (playbackNonce !== options.nonce) {
        resolve('ok');
        return;
      }
      try {
        const audio = new Audio(url);
        audio.volume = options.volume01;
        activeFallbackAudio = audio;

        let settled = false;
        const cleanup = (res: 'ok' | 'blocked' | 'error') => {
          if (settled) return;
          settled = true;
          audio.onended = null;
          audio.onerror = null;
          if (activeFallbackAudio === audio) {
            activeFallbackAudio = null;
          }
          resolve(res);
        };

        audio.onended = () => cleanup('ok');
        audio.onerror = () => cleanup('error');

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              // Playing normally
            })
            .catch((err: unknown) => {
              const errName = err instanceof Error ? err.name : '';
              if (errName === 'NotAllowedError') {
                cleanup('blocked');
              } else {
                cleanup('error');
              }
            });
        }
      } catch {
        resolve('error');
      }
    });

  for (const chunk of chunks) {
    if (playbackNonce !== options.nonce) return;

    const primaryUrl = isExactTestPhrase
      ? TEST_MP3_PATH
      : `/api/tts?text=${encodeURIComponent(chunk)}`;

    let status = await playUrl(primaryUrl);

    if (status === 'error') {
      // Offline or upstream TTS unavailable -> play bundled local Vietnamese MP3 file (never silent!)
      const localMp3 = isExactTestPhrase ? TEST_MP3_PATH : FALLBACK_MP3_PATH;
      status = await playUrl(localMp3);
      if (status === 'error') {
        playSoftAudioBeepFallback(options.volume01);
      }
      break;
    }

    if (status === 'blocked') {
      markSpeechBlocked(text);
      options.onEnd?.();
      return;
    }
  }

  finishPlayback();
}

export function speakVietnamese(
  text: string,
  options: {
    volume?: number;
    persona?: VoicePersonaId;
    enabled?: boolean;
    forceStandard?: boolean;
    onEnd?: () => void;
  } = {}
) {
  if (options.enabled === false || !text.trim()) {
    setGlobalSelfAudioState({ isSpeakingOutput: false });
    runtimeState.isSpeaking = false;
    notifyVoiceListeners();
    options.onEnd?.();
    return;
  }

  initVoiceUnlockListeners();
  playbackNonce += 1;
  const myNonce = playbackNonce;

  const volume01 =
    options.forceStandard || options.volume === undefined || options.volume >= 95
      ? 1.0
      : Math.max(0.15, Math.min(1.0, options.volume / 100));

  stopFallbackSpeechAudio();

  // If user never interacted yet and browser hasn't unlocked audio, try unlocking context quietly;
  // if speechSynthesis refuses or stalls silently, markSpeechBlocked triggers the interactive bubble.
  if (!isSpeechSynthesisSupported()) {
    void playMp3AudioFallback(text, { volume01, nonce: myNonce, onEnd: options.onEnd });
    return;
  }

  const runSpeechSynthesis = () => {
    if (playbackNonce !== myNonce) return;

    try {
      const voices = window.speechSynthesis.getVoices?.() || [];
      const viVoice =
        voices.find((v) => v.lang.toLowerCase() === 'vi-vn') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('vi')) ||
        voices.find((v) => v.name.toLowerCase().includes('vietnam'));
      const defaultVoice = voices.find((v) => v.default) || voices[0] || null;

      const utterance = new SpeechSynthesisUtterance(text);

      if (viVoice) {
        utterance.voice = viVoice;
        utterance.lang = viVoice.lang || 'vi-VN';
      } else if (defaultVoice) {
        // Fall back to system default voice if no vi-VN voice is installed
        utterance.voice = defaultVoice;
        utterance.lang = defaultVoice.lang || 'vi-VN';
      } else {
        utterance.lang = 'vi-VN';
      }

      const persona =
        VOICE_PERSONAS.find((p) => p.id === (options.persona || 'gentle_girl')) ?? VOICE_PERSONAS[0];
      utterance.pitch = options.forceStandard ? 1.0 : persona.pitch;
      utterance.rate = options.forceStandard ? 1.0 : persona.rate;
      utterance.volume = volume01;

      let started = false;
      let settled = false;

      const clearWatchdog = () => {
        if (speechWatchdogTimer !== null) {
          window.clearTimeout(speechWatchdogTimer);
          speechWatchdogTimer = null;
        }
      };

      const done = () => {
        if (settled) return;
        settled = true;
        clearWatchdog();
        if (playbackNonce === myNonce) {
          runtimeState.isSpeaking = false;
          setGlobalSelfAudioState({ isSpeakingOutput: false });
          notifyVoiceListeners();
        }
        options.onEnd?.();
      };

      utterance.onstart = () => {
        if (playbackNonce !== myNonce) return;
        started = true;
        clearWatchdog();
        runtimeState.audioUnlocked = true;
        runtimeState.speechBlocked = false;
        runtimeState.pendingBlockedText = '';
        runtimeState.usingMp3Fallback = false;
        runtimeState.isSpeaking = true;
        setGlobalSelfAudioState({ isSpeakingOutput: true });
        notifyVoiceListeners();
      };

      utterance.onend = done;

      utterance.onerror = (ev: SpeechSynthesisErrorEvent) => {
        if (settled || playbackNonce !== myNonce) return;
        settled = true;
        clearWatchdog();
        const errCode = ev?.error || '';
        if (errCode === 'not-allowed' || (!runtimeState.audioUnlocked && errCode === 'interrupted')) {
          markSpeechBlocked(text);
          options.onEnd?.();
          return;
        }
        // Any speechSynthesis error -> immediately fall back to pre-recorded / proxy MP3 Audio!
        void playMp3AudioFallback(text, { volume01, nonce: myNonce, onEnd: options.onEnd });
      };

      runtimeState.isSpeaking = true;
      setGlobalSelfAudioState({ isSpeakingOutput: true });
      notifyVoiceListeners();

      window.speechSynthesis.resume?.();
      window.speechSynthesis.speak(utterance);

      // Watchdog: in iframe / headless Chrome Preview, speechSynthesis sometimes stalls silently
      // without firing onstart/onerror. After 750ms of silence, either show tap-to-enable bubble
      // (if not unlocked yet) or immediately switch to MP3 Audio fallback!
      speechWatchdogTimer = window.setTimeout(() => {
        if (settled || started || playbackNonce !== myNonce) return;
        const stillIdle = !window.speechSynthesis.speaking;
        if (stillIdle) {
          settled = true;
          try {
            window.speechSynthesis.cancel();
          } catch {
            // Ignore
          }
          if (!runtimeState.audioUnlocked) {
            markSpeechBlocked(text);
            options.onEnd?.();
          } else {
            void playMp3AudioFallback(text, { volume01, nonce: myNonce, onEnd: options.onEnd });
          }
        }
      }, 750);
    } catch {
      void playMp3AudioFallback(text, { volume01, nonce: myNonce, onEnd: options.onEnd });
    }
  };

  // Preserve synchronous user-gesture call stack if nothing is currently speaking;
  // only cancel + brief delay when interrupting an active utterance (avoids Chromium cancel() drop bug).
  if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
    speechCancelDelayTimer = window.setTimeout(runSpeechSynthesis, 45);
  } else {
    runSpeechSynthesis();
  }
}

let audioCtx: AudioContext | null = null;
let musicMasterGain: GainNode | null = null;
let musicInterval: number | null = null;

export function stopMusicAudio() {
  if (musicInterval !== null) {
    window.clearInterval(musicInterval);
    musicInterval = null;
  }
  musicMasterGain = null;
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
}

export function setMusicAudioVolume(mediaVolumePercent: number) {
  if (musicMasterGain && audioCtx) {
    const val = Math.max(0.01, Math.min(0.35, (mediaVolumePercent / 100) * 0.22));
    musicMasterGain.gain.setValueAtTime(val, audioCtx.currentTime);
  }
}

export function startMusicAudio(mediaVolumePercent: number) {
  stopMusicAudio();
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audioCtx = new Ctx();
    const masterGain = audioCtx.createGain();
    musicMasterGain = masterGain;
    masterGain.gain.value = Math.max(0.02, Math.min(0.35, (mediaVolumePercent / 100) * 0.22));
    masterGain.connect(audioCtx.destination);

    // Gentle sentimental Vietnamese ballad chord progression (Am - F - C - G)
    const chords = [
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [261.63, 329.63, 392.0],
      [196.0, 246.94, 293.66],
    ];
    let step = 0;

    const playChord = () => {
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      const notes = chords[step % chords.length];
      step += 1;

      notes.forEach((freq, idx) => {
        if (!audioCtx) return;
        const osc = audioCtx.createOscillator();
        const noteGain = audioCtx.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now);

        noteGain.gain.setValueAtTime(0.001, now);
        noteGain.gain.exponentialRampToValueAtTime(0.35 / (idx + 1), now + 0.15);
        noteGain.gain.exponentialRampToValueAtTime(0.001, now + 1.45);

        osc.connect(noteGain);
        noteGain.connect(masterGain);
        osc.start(now);
        osc.stop(now + 1.5);
      });
    };

    playChord();
    musicInterval = window.setInterval(playChord, 1500);
  } catch {
    // Ignore audio context restrictions if blocked
  }
}
