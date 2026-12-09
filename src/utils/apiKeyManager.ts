import {
  AiProviderType,
  ApiKeyManagerConfig,
  ApiKeySlot,
  ApiKeySlotStatus,
  ApiRoutingMode,
} from '../types/app';

export const API_KEY_STORAGE_KEY = 'vl_api_key_manager_v1';
export const DEFAULT_COOLDOWN_MINUTES = 5;

export interface ProviderPresetInfo {
  provider: AiProviderType;
  label: string;
  defaultModel: string;
  models: string[];
  defaultBaseUrl: string;
  getKeyUrl: string;
  getKeyLabel: string;
  keyPlaceholder: string;
  description: string;
}

export const PROVIDER_PRESETS: Record<AiProviderType, ProviderPresetInfo> = {
  gemini: {
    provider: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'],
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    getKeyUrl: 'https://aistudio.google.com/app/apikey',
    getKeyLabel: 'Lấy Key Gemini miễn phí',
    keyPlaceholder: 'AIzaSy...',
    description: 'Ưu tiên tốc độ phản hồi nhanh và miễn phí hạn mức cao qua Google AI Studio.',
  },
  groq: {
    provider: 'groq',
    label: 'Groq',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen/qwen3-32b'],
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    getKeyUrl: 'https://console.groq.com/keys',
    getKeyLabel: 'Lấy Key Groq miễn phí',
    keyPlaceholder: 'gsk_...',
    description: 'Tốc độ suy luận cực nhanh, phù hợp làm dự phòng khi key chính hết hạn ngạch.',
  },
  openrouter: {
    provider: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'openrouter/free',
    models: [
      'openrouter/free',
      'meta-llama/llama-3.3-70b-instruct:free',
      'google/gemma-3-27b-it:free',
      'qwen/qwen3-next-80b-a3b-instruct:free',
    ],
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    getKeyUrl: 'https://openrouter.ai/keys',
    getKeyLabel: 'Lấy Key OpenRouter miễn phí',
    keyPlaceholder: 'sk-or-v1-...',
    description: 'Tập hợp nhiều model miễn phí và trả phí trên một đầu nối duy nhất.',
  },
  openai: {
    provider: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o'],
    defaultBaseUrl: 'https://api.openai.com/v1',
    getKeyUrl: 'https://platform.openai.com/api-keys',
    getKeyLabel: 'Lấy Key OpenAI',
    keyPlaceholder: 'sk-proj-...',
    description: 'Hỗ trợ chuẩn OpenAI Chat Completions cho trợ lý đơn hàng và phân tích.',
  },
  deepseek: {
    provider: 'deepseek',
    label: 'DeepSeek',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    getKeyUrl: 'https://platform.deepseek.com/api_keys',
    getKeyLabel: 'Lấy Key DeepSeek',
    keyPlaceholder: 'sk-...',
    description: 'Chi phí tối ưu cho tác vụ hội thoại, tổng hợp thông báo và hỗ trợ bán hàng.',
  },
  anthropic: {
    provider: 'anthropic',
    label: 'Anthropic Claude',
    defaultModel: 'claude-3-5-haiku-latest',
    models: ['claude-3-5-haiku-latest', 'claude-3-7-sonnet-latest'],
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    getKeyUrl: 'https://console.anthropic.com/settings/keys',
    getKeyLabel: 'Lấy Key Claude',
    keyPlaceholder: 'sk-ant-...',
    description: 'Phù hợp xử lý ngôn ngữ tự nhiên, đối thoại nhiều bước và tóm tắt dữ liệu.',
  },
  custom: {
    provider: 'custom',
    label: 'API Tùy chỉnh (OpenAI Compatible)',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'custom-model'],
    defaultBaseUrl: 'https://api.openai.com/v1',
    getKeyUrl: 'https://aistudio.google.com/app/apikey',
    getKeyLabel: 'Mở trang lấy Key',
    keyPlaceholder: 'Nhập API Key...',
    description: 'Kết nối endpoint tương thích chuẩn OpenAI với địa chỉ máy chủ tự cấu hình.',
  },
};

export interface SmartChatMessageInput {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface SmartChatCompletionOptions {
  messages: SmartChatMessageInput[];
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  preferredSlotId?: string;
}

export interface SmartChatCompletionResult {
  text: string;
  slotId: string;
  slotLabel: string;
  provider: AiProviderType;
  model: string;
  latencyMs: number;
  triedSlotIds: string[];
  switchedFromError?: boolean;
}

export interface SlotHealthSummary {
  totalSlots: number;
  configuredSlots: number;
  activeSlots: number;
  cooldownSlots: number;
  errorSlots: number;
}

function nowMs(): number {
  return Date.now();
}

export function createDefaultSlot(
  slotIndex: number,
  provider: AiProviderType = 'gemini',
  overrides: Partial<ApiKeySlot> = {}
): ApiKeySlot {
  const preset = PROVIDER_PRESETS[provider] || PROVIDER_PRESETS.gemini;
  const idx = Math.max(1, slotIndex);
  return {
    id: `api_slot_${idx}_${provider}`,
    slotIndex: idx,
    provider,
    label: overrides.label || `${preset.label} #${idx}`,
    apiKey: overrides.apiKey || '',
    model: overrides.model || preset.defaultModel,
    baseUrl: overrides.baseUrl || preset.defaultBaseUrl,
    priority: overrides.priority ?? idx,
    enabled: overrides.enabled ?? true,
    status: overrides.status || 'active',
    cooldownUntil: overrides.cooldownUntil,
    lastError: overrides.lastError,
    lastErrorCode: overrides.lastErrorCode,
    lastErrorAt: overrides.lastErrorAt,
    lastUsedAt: overrides.lastUsedAt,
    successCount: overrides.successCount ?? 0,
    failCount: overrides.failCount ?? 0,
  };
}

export function createDefaultApiKeyConfig(): ApiKeyManagerConfig {
  return {
    routingMode: 'priority',
    cooldownMinutes: DEFAULT_COOLDOWN_MINUTES,
    roundRobinCursor: 0,
    slots: [
      createDefaultSlot(1, 'gemini', { label: 'Gemini Chính #1', priority: 1 }),
      createDefaultSlot(2, 'groq', { label: 'Groq Dự phòng #2', priority: 2 }),
      createDefaultSlot(3, 'openrouter', { label: 'OpenRouter Dự phòng #3', priority: 3 }),
    ],
  };
}

function normalizeSlot(raw: unknown, indexFallback: number): ApiKeySlot {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<ApiKeySlot>;
  const provider: AiProviderType =
    obj.provider && obj.provider in PROVIDER_PRESETS ? obj.provider : 'gemini';
  const preset = PROVIDER_PRESETS[provider];
  const slotIndex =
    typeof obj.slotIndex === 'number' && Number.isFinite(obj.slotIndex) && obj.slotIndex > 0
      ? Math.floor(obj.slotIndex)
      : indexFallback;

  let status: ApiKeySlotStatus =
    obj.status === 'active' ||
    obj.status === 'cooldown' ||
    obj.status === 'disabled' ||
    obj.status === 'error'
      ? obj.status
      : 'active';

  const cooldownUntil =
    typeof obj.cooldownUntil === 'number' && Number.isFinite(obj.cooldownUntil)
      ? obj.cooldownUntil
      : undefined;

  if (status === 'cooldown' && (!cooldownUntil || cooldownUntil <= nowMs())) {
    status = 'active';
  }

  return {
    id:
      typeof obj.id === 'string' && obj.id.trim().length > 0
        ? obj.id.trim()
        : `api_slot_${slotIndex}_${provider}`,
    slotIndex,
    provider,
    label:
      typeof obj.label === 'string' && obj.label.trim().length > 0
        ? obj.label.trim()
        : `${preset.label} #${slotIndex}`,
    apiKey: typeof obj.apiKey === 'string' ? obj.apiKey.trim() : '',
    model:
      typeof obj.model === 'string' && obj.model.trim().length > 0
        ? obj.model.trim()
        : preset.defaultModel,
    baseUrl:
      typeof obj.baseUrl === 'string' && obj.baseUrl.trim().length > 0
        ? obj.baseUrl.trim()
        : preset.defaultBaseUrl,
    priority:
      typeof obj.priority === 'number' && Number.isFinite(obj.priority)
        ? obj.priority
        : slotIndex,
    enabled: obj.enabled !== false,
    status,
    cooldownUntil,
    lastError: typeof obj.lastError === 'string' ? obj.lastError : undefined,
    lastErrorCode:
      typeof obj.lastErrorCode === 'number' && Number.isFinite(obj.lastErrorCode)
        ? obj.lastErrorCode
        : undefined,
    lastErrorAt:
      typeof obj.lastErrorAt === 'number' && Number.isFinite(obj.lastErrorAt)
        ? obj.lastErrorAt
        : undefined,
    lastUsedAt:
      typeof obj.lastUsedAt === 'number' && Number.isFinite(obj.lastUsedAt)
        ? obj.lastUsedAt
        : undefined,
    successCount:
      typeof obj.successCount === 'number' && Number.isFinite(obj.successCount)
        ? obj.successCount
        : 0,
    failCount:
      typeof obj.failCount === 'number' && Number.isFinite(obj.failCount) ? obj.failCount : 0,
  };
}

export function releaseExpiredCooldowns(
  config: ApiKeyManagerConfig,
  currentTimeMs: number = nowMs()
): { config: ApiKeyManagerConfig; changed: boolean } {
  let changed = false;
  const nextSlots = config.slots.map((slot) => {
    if (
      slot.status === 'cooldown' &&
      (!slot.cooldownUntil || slot.cooldownUntil <= currentTimeMs)
    ) {
      changed = true;
      return {
        ...slot,
        status: 'active' as ApiKeySlotStatus,
        cooldownUntil: undefined,
      };
    }
    return slot;
  });

  if (!changed) {
    return { config, changed: false };
  }

  return {
    config: {
      ...config,
      slots: nextSlots,
    },
    changed: true,
  };
}

export function loadApiKeyConfig(): ApiKeyManagerConfig {
  if (typeof window === 'undefined') {
    return createDefaultApiKeyConfig();
  }
  try {
    const raw = window.localStorage.getItem(API_KEY_STORAGE_KEY);
    if (!raw) {
      return createDefaultApiKeyConfig();
    }
    const parsed = JSON.parse(raw) as Partial<ApiKeyManagerConfig>;
    const rawSlots = Array.isArray(parsed.slots) ? parsed.slots : [];
    const normalizedSlots =
      rawSlots.length > 0
        ? rawSlots.map((item, idx) => normalizeSlot(item, idx + 1))
        : createDefaultApiKeyConfig().slots;

    const routingMode:
