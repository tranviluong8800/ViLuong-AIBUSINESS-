import {
  AiProviderType,
  ApiKeyManagerConfig,
  AppSettings,
  Customer,
  InventoryItem,
  NotificationItem,
  Order,
  WeatherInfo,
} from '../types/app';
import {
  buildZaloDeepLink,
  formatCurrencyCompact,
  formatDateVi,
  formatVND,
  normalizeVietnamesePhone,
  removeVietnameseDiacritics,
} from './format';
import { loadApiKeyConfig, smartChatCompletion } from './apiKeyManager';
import {
  getCurrentGpsLocation,
  openGoogleMapsDirectionsExternal,
  openYouTubeDirectPlayback,
} from './capacitorBridge';
import { speakText } from './tts';

export interface AssistantActionSuggestion {
  id: string;
  type:
    | 'create_order'
    | 'open_maps'
    | 'open_youtube'
    | 'read_weather'
    | 'open_zalo'
    | 'view_orders'
    | 'view_customers';
  label: string;
  payload?: Record<string, unknown>;
}

export interface AssistantReplyResult {
  replyText: string;
  providerUsed?: AiProviderType | 'local_engine';
  modelUsed?: string;
  slotLabel?: string;
  latencyMs?: number;
  switchedFromError?: boolean;
  actions?: AssistantActionSuggestion[];
}

export interface YouTubeTrackMatch {
  videoId: string;
  title: string;
  artist?: string;
  query: string;
  watchUrl: string;
}

const CURATED_MUSIC_CATALOG: YouTubeTrackMatch[] = [
  {
    videoId: 'k2q5Evx65Bo',
    title: 'Nơi Này Có Anh',
    artist: 'Sơn Tùng M-TP',
    query: 'Nơi Này Có Anh Sơn Tùng M-TP',
    watchUrl: 'https://www.youtube.com/watch?v=k2q5Evx65Bo&autoplay=1',
  },
  {
    videoId: 'JGwWNGJdvx8',
    title: 'Shape of You',
    artist: 'Ed Sheeran',
    query: 'Shape of You Ed Sheeran',
    watchUrl: 'https://www.youtube.com/watch?v=JGwWNGJdvx8&autoplay=1',
  },
  {
    videoId: 'pRpeEdMmmQ0',
    title: 'Waka Waka',
    artist: 'Shakira',
    query: 'Waka Waka Shakira',
    watchUrl: 'https://www.youtube.com/watch?v=pRpeEdMmmQ0&autoplay=1',
  },
  {
    videoId: '2Vv-BfVoq4g',
    title: 'Perfect',
    artist: 'Ed Sheeran',
    query: 'Perfect Ed Sheeran',
    watchUrl: 'https://www.youtube.com/watch?v=2Vv-BfVoq4g&autoplay=1',
  },
  {
    videoId: 'RgKAFK5djSk',
    title: 'See You Again',
    artist: 'Wiz Khalifa ft. Charlie Puth',
    query: 'See You Again Wiz Khalifa Charlie Puth',
    watchUrl: 'https://www.youtube.com/watch?v=RgKAFK5djSk&autoplay=1',
  },
];

export function resolveYouTubeSongRequest(rawPrompt: string): YouTubeTrackMatch {
  const cleaned = rawPrompt
    .replace(
      /^(mở|mo|phát|phat|bật|bat|nghe|cho nghe|tìm|tim)\s+(bài hát|bai hat|nhạc|nhac|mv|video|youtube)?\s*/i,
      ''
    )
    .replace(/\s+(trên youtube|tren youtube|bằng youtube|bang youtube|nha|đi|di)$/i, '')
    .trim();

  const searchQuery = cleaned || 'nhạc bolero hay nhất';
  const normQuery = removeVietnameseDiacritics(searchQuery).toLowerCase();

  for (const track of CURATED_MUSIC_CATALOG) {
    const normTitle = removeVietnameseDiacritics(track.title).toLowerCase();
    const normArtist = removeVietnameseDiacritics(track.artist || '').toLowerCase();
    if (normQuery.includes(normTitle) || (normArtist && normQuery.includes(normArtist))) {
      return {
        ...track,
        query: searchQuery,
      };
    }
  }

  return {
    videoId: '',
    title: searchQuery,
    query: searchQuery,
    watchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`,
  };
}

export async function triggerDirectSongPlayback(
  rawPromptOrTrack: string | YouTubeTrackMatch,
  options?: {
    speakConfirmation?: boolean;
    persona?: AppSettings['voicePersona'];
    volume?: number;
  }
): Promise<YouTubeTrackMatch> {
  const match =
    typeof rawPromptOrTrack === 'string'
      ? resolveYouTubeSongRequest(rawPromptOrTrack)
      : rawPromptOrTrack;

  if (options?.speakConfirmation !== false) {
    void speakText(`Đang mở bài ${match.title} trên YouTube cho anh Lương.`, {
      persona: options?.persona || 'gentle_girl',
      volume: options?.volume ?? 90,
    });
  }

  await openYouTubeDirectPlayback({
    videoId: match.videoId,
    query: match.query,
    title: match.title,
  });

  return match;
}

export function buildWeatherSpeechScript(weather?: WeatherInfo | null): string {
  if (!weather) {
    return 'Hiện chưa có dữ liệu thời tiết mới. Anh Lương có thể bấm làm mới thời tiết để cập nhật nhiệt độ và dự báo hiện tại.';
  }

  const parts: string[] = [];
  if (weather.location) {
    parts.push(`Thời tiết tại ${weather.location}`);
  } else {
    parts.push('Thông báo thời tiết hiện tại');
  }

  if (typeof weather.temperatureC === 'number' && Number.isFinite(weather.temperatureC)) {
    parts.push(`nhiệt độ khoảng ${Math.round(weather.temperatureC)} độ C`);
  }

  if (weather.condition) {
    parts.push(`trạng thái ${weather.condition}`);
  }

  if (typeof weather.humidity === 'number' && Number.isFinite(weather.humidity)) {
    parts.push(`độ ẩm ${Math.round(weather.humidity)} phần trăm`);
  }

  if (typeof weather.windKmh === 'number' && Number.isFinite(weather.windKmh)) {
    parts.push(`gió khoảng ${Math.round(weather.windKmh)} km trên giờ`);
  }

  if (weather.advice) {
    parts.push(weather.advice);
  }

  return parts.join(', ') + '.';
}

export async function readWeatherAloudNow(
  weather?: WeatherInfo | null,
  settings?: Pick<AppSettings, 'voicePersona' | 'voiceVolume' | 'voiceRate' | 'voicePitch'>
): Promise<string> {
  const script = buildWeatherSpeechScript(weather);
  await speakText(script, {
    persona: settings?.voicePersona || 'gentle_girl',
    volume: settings?.voiceVolume ?? 90,
    rate: settings?.voiceRate,
    pitch: settings?.voicePitch,
  });
  return script;
}

function buildBusinessContextSummary(context: {
  orders: Order[];
  customers: Customer[];
  inventory: InventoryItem[];
  notifications: NotificationItem[];
  weather?: WeatherInfo | null;
}): string {
  const totalOrders = context.orders.length;
  const totalRevenue = context.orders.reduce((sum, o) => sum + (o.totalPrice || 0), 0);
  const totalRemaining = context.orders.reduce((sum, o) => sum + (o.remainingAmount || 0), 0);
  const unpaidOrders = context.orders.filter((o) => (o.remainingAmount || 0) > 0);
  const lowStockItems = context.inventory.filter((i) => i.stockQty <= 2);
  const unreadNotifs = context.notifications.filter((n) => !n.read);

  const lines: string[] = [
    `Tổng đơn hàng: ${totalOrders} đơn | Doanh số: ${formatVND(totalRevenue)} | Còn nợ: ${formatVND(totalRemaining)} (${unpaidOrders.length} đơn còn nợ).`,
    `Khách hàng: ${context.customers.length} khách | Mặt hàng kho: ${context.inventory.length} máy/linh kiện (sắp hết/tồn thấp: ${lowStockItems.length} mặt).`,
    `Thông báo: ${context.notifications.length} tin (${unreadNotifs.length} chưa đọc).`,
  ];

  if (context.weather) {
    lines.push(
      `Thời tiết ${context.weather.location || ''}: ${context.weather.temperatureC ?? '--'}°C, ${context.weather.condition || ''}.`
    );
  }

  if (unpaidOrders.length > 0) {
    const sampleDebt = unpaidOrders
      .slice(0, 4)
      .map(
        (o) =>
          `- ${o.orderCode} | ${o.customerName} | Máy: ${o.productName} | Còn nợ: ${formatCurrencyCompact(o.remainingAmount)}`
      )
      .join('\n');
    lines.push(`Danh sách đơn còn nợ nổi bật:\n${sampleDebt}`);
  }

  return lines.join('\n');
}

function answerFromLocalBusinessData(
  prompt: string,
  context: {
    orders: Order[];
    customers: Customer[];
    inventory: InventoryItem[];
    notifications: NotificationItem[];
    weather?: WeatherInfo | null;
  }
): AssistantReplyResult | null {
  const norm = removeVietnameseDiacritics(prompt).toLowerCase().trim();

  // Thời tiết
  if (norm.includes('thoi tiet') || norm.includes('nhiet do') || norm.includes('troi mua')) {
    const speech = buildWeatherSpeechScript(context.weather);
    return {
      replyText: speech,
      providerUsed: 'local_engine',
      actions: [
        {
          id: 'act_read_weather',
          type: 'read_weather',
          label: 'Đọc lại thời tiết',
        },
      ],
    };
  }

  // Công nợ / đơn hàng còn nợ
  if (
    norm.includes('cong no') ||
    norm.includes('con no') ||
    norm.includes('chua thanh toan') ||
    norm.includes('no tien')
  ) {
    const debtOrders = context.orders.filter((o) => (o.remainingAmount || 0) > 0);
    if (debtOrders.length === 0) {
      return {
        replyText: 'Hiện tại không có đơn hàng nào còn công nợ. Tất cả đơn đã thanh toán xong.',
        providerUsed: 'local_engine',
      };
    }

    const totalDebt = debtOrders.reduce((s, o) => s + (o.remainingAmount || 0), 0);
    const itemsText = debtOrders
      .slice(0, 8)
      .map(
        (o) =>
          `• ${o.customerName} (${o.orderCode}) — ${o.productName}: còn nợ ${formatVND(o.remainingAmount)}`
      )
      .join('\n');

    return {
      replyText: `Tổng công nợ hiện tại là ${formatVND(totalDebt)} trên ${debtOrders.length} đơn:\n${itemsText}`,
      providerUsed: 'local_engine',
      actions: [
        {
          id: 'act_view_orders',
          type: 'view_orders',
          label: 'Xem danh sách đơn hàng',
        },
      ],
    };
  }

  // Doanh thu / doanh số / tổng kết
  if (
    norm.includes('doanh thu') ||
    norm.includes('doanh so') ||
    norm.includes('bao cao') ||
    norm.includes('tong ket')
  ) {
    const totalRevenue = context.orders.reduce((s, o) => s + (o.totalPrice || 0), 0);
    const totalDeposit = context.orders.reduce((s, o) => s + (o.depositAmount || 0), 0);
    const totalRemaining = context.orders.reduce((s, o) => s + (o.remainingAmount || 0), 0);

    return {
      replyText: [
        `Báo cáo nhanh Vĩ Lương Business (${formatDateVi(new Date())}):`,
        `• Tổng đơn hàng: ${context.orders.length} đơn`,
        `• Tổng giá trị đơn: ${formatVND(totalRevenue)}`,
        `• Đã thu / cọc: ${formatVND(totalDeposit)}`,
        `• Còn lại phải thu: ${formatVND(totalRemaining)}`,
      ].join('\n'),
      providerUsed: 'local_engine',
    };
  }

  // Tìm khách hàng theo tên hoặc SĐT
  if (norm.includes('khach hang') || norm.includes('sdt') || norm.includes('so dien thoai')) {
    const cleanPhone = normalizeVietnamesePhone(prompt);
    const matched = context.customers.filter((c) => {
      if (cleanPhone && normalizeVietnamesePhone(c.phone).includes(cleanPhone)) return true;
      const nName = removeVietnameseDiacritics(c.name || '').toLowerCase();
      return nName.length >= 2 && norm.includes(nName);
    });

    if (matched.length > 0) {
      const listStr = matched
        .slice(0, 5)
        .map(
          (c) =>
            `• ${c.name} — SĐT: ${c.phone || 'Chưa có'} — Địa chỉ: ${c.address || 'Chưa cập nhật'}`
        )
        .join('\n');
      const first = matched[0];
      const actions: AssistantActionSuggestion[] = [
        {
          id: 'act_view_customers',
          type: 'view_customers',
          label: 'Mở danh sách khách hàng',
        },
      ];
      if (first.phone) {
        actions.push({
          id: 'act_open_zalo',
          type: 'open_zalo',
          label: `Nhắn Zalo ${first.name}`,
          payload: { url: buildZaloDeepLink(first.phone) },
        });
      }
      return {
        replyText: `Tìm thấy ${matched.length} khách hàng phù hợp:\n${listStr}`,
        providerUsed: 'local_engine',
        actions,
      };
    }
  }

  return null;
}

export async function runAssistantQuery(params: {
  prompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  orders: Order[];
  customers: Customer[];
  inventory: InventoryItem[];
  notifications: NotificationItem[];
  weather?: WeatherInfo | null;
  settings?: AppSettings;
  apiConfig?: ApiKeyManagerConfig;
}): Promise<AssistantReplyResult> {
  const cleanPrompt = (params.prompt || '').trim();
  if (!cleanPrompt) {
    return {
      replyText: 'Anh Lương nhập hoặc đọc yêu cầu để em hỗ trợ ngay nhé.',
      providerUsed: 'local_engine',
    };
  }

  const norm = removeVietnameseDiacritics(cleanPrompt).toLowerCase();

  // Lệnh mở bài hát / YouTube trực tiếp (Lỗi #8)
  if (
    /\b(mo|phat|bat|nghe)\s+(bai hat|nhac|mv|video|youtube)\b/.test(norm) ||
    norm.includes('youtube')
  ) {
    const track = await triggerDirectSongPlayback(cleanPrompt, {
      speakConfirmation: false,
      persona: params.settings?.voicePersona,
      volume: params.settings?.voiceVolume,
    });
    return {
      replyText: `Đã mở phát trực tiếp bài "${track.title}" trên YouTube.`,
      providerUsed: 'local_engine',
      actions: [
        {
          id: 'act_yt_direct',
          type: 'open_youtube',
          label: `Phát lại "${track.title}" trên YouTube`,
          payload: { track },
        },
      ],
    };
  }

  // Lệnh mở Google Maps dẫn đường (Lỗi #7)
  if (
    norm.includes('google maps') ||
    norm.includes('dan duong') ||
    norm.includes('chi duong') ||
    norm.includes('dinh vi')
  ) {
    const destMatch = cleanPrompt.match(
      /(?:đến|den|tới|toi|dẫn đường tới|dẫn đường đến|chỉ đường tới|chỉ đường đến)\s+(.+)$/i
    );
    const destination = (destMatch?.[1] || 'Bình Trị Đông, TP. Hồ Chí Minh').trim();
    const gps = await getCurrentGpsLocation({ timeoutMs: 5000 }).catch(() => null);
    const origin =
      gps && gps.ok && typeof gps.lat === 'number' && typeof gps.lng === 'number'
        ? `${gps.lat},${gps.lng}`
        : '';

    await openGoogleMapsDirectionsExternal({
      origin,
      destination,
      travelMode: 'driving',
    });

    return {
      replyText: origin
        ? `Đã mở Google Maps dẫn đường từ vị trí hiện tại đến "${destination}".`
        : `Đã mở Google Maps với điểm đến "${destination}".`,
      providerUsed: 'local_engine',
      actions: [
        {
          id: 'act_maps_dir',
          type: 'open_maps',
          label: `Mở lộ trình đến ${destination}`,
          payload: { origin, destination },
        },
      ],
    };
  }

  // Trả lời nhanh từ dữ liệu nội bộ nếu là truy vấn sổ sách/thời tiết/khách hàng đặc thù
  const localHit = answerFromLocalBusinessData(cleanPrompt, {
    orders: params.orders,
    customers: params.customers,
    inventory: params.inventory,
    notifications: params.notifications,
    weather: params.weather,
  });
  if (localHit) {
    return localHit;
  }

  // Gọi AI qua Smart API Key Failover (Lỗi #12)
  const config = params.apiConfig || loadApiKeyConfig();
  const hasAnyKey = config.slots.some((s) => s.enabled && s.apiKey.trim().length > 0);

  if (!hasAnyKey) {
    const contextSummary = buildBusinessContextSummary({
      orders: params.orders,
      customers: params.customers,
      inventory: params.inventory,
      notifications: params.notifications,
      weather: params.weather,
    });
    return {
      replyText: `Chưa cấu hình API Key AI nên em trả lời nhanh từ dữ liệu hiện tại:\n${contextSummary}\n\nAnh có thể thêm API Key ở tab Cài đặt (nút Dán / Lưu / Lấy Key miễn phí) để hỏi đáp AI sâu hơn.`,
      providerUsed: 'local_engine',
    };
  }

  const businessContext = buildBusinessContextSummary({
    orders: params.orders,
    customers: params.customers,
    inventory: params.inventory,
    notifications: params.notifications,
    weather: params.weather,
  });

  const systemPrompt = [
    'Bạn là trợ lý kinh doanh VĨ LƯƠNG Ai BUSINESS hỗ trợ anh Trần Vĩ Lương trong lĩnh vực máy móc ngành giày da, ba lô túi xách, đơn hàng, khách hàng và quản lý cửa hàng.',
    'Trả lời ngắn gọn, rõ ràng, thực tế, tiếng Việt tự nhiên, không nịnh hót sáo rỗng.',
    `Dữ liệu cửa hàng hiện tại:\n${businessContext}`,
  ].join('\n');

  const recentHistory = (params.history || []).slice(-6).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  try {
    const aiRes = await smartChatCompletion(
      {
        systemPrompt,
        messages: [...recentHistory, { role: 'user', content: cleanPrompt }],
        temperature: 0.45,
        maxTokens: 900,
        timeoutMs: 12000,
      },
      config
    );

    return {
      replyText: aiRes.text,
      providerUsed: aiRes.provider,
      modelUsed: aiRes.model,
      slotLabel: aiRes.slotLabel,
      latencyMs: aiRes.latencyMs,
      switchedFromError: aiRes.switchedFromError,
    };
  } catch (err) {
    const fallbackSummary = buildBusinessContextSummary({
      orders: params.orders,
      customers: params.customers,
      inventory: params.inventory,
      notifications: params.notifications,
      weather: params.weather,
    });
    const reason = err instanceof Error && err.message ? err.message : 'Tất cả API Key tạm thời lỗi';
    return {
      replyText: `Tạm thời không gọi được máy chủ AI (${reason}). Dưới đây là tổng hợp nhanh từ dữ liệu máy:\n${fallbackSummary}`,
      providerUsed: 'local_engine',
    };
  }
}
