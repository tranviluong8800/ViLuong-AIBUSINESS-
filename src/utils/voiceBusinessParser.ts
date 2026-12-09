import {
  InventoryItem,
  Order,
  ParsedTransferAlert,
  PaymentMethod,
  RemainingMethod,
  VoiceOrderDraft,
} from '../types/app';
import {
  extractVietnamesePhonesFromText,
  generateOrderCode,
  normalizeVietnamesePhone,
  parseNumberInput,
  removeVietnameseDiacritics,
} from './format';

export interface ParsedVoiceOrderResult {
  draft: VoiceOrderDraft;
  matchedInventory?: InventoryItem;
  confidence: 'high' | 'medium' | 'low';
}

function cleanNameCandidate(raw: string): string {
  return raw
    .replace(
      /\b(anh|chị|chi|em|cô|co|chú|chu|bác|bac|ông|ong|bà|ba|khách|khach|tên|ten|số điện thoại|sdt|sđt|điện thoại|dien thoai|zalo|địa chỉ|dia chi|mua|lấy|lay|đặt|dat|máy|may|giá|gia|cọc|coc|thanh toán|thanh toan|giao|hẹn|hen)\b/gi,
      ' '
    )
    .replace(/[^\p{L}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCustomerName(text: string): string {
  const patterns = [
    /(?:khách|khach hàng|khach hang|tên|ten)\s+(?:là\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]{2,32}?)(?=\s+(?:số|sdt|sđt|điện thoại|zalo|địa chỉ|dia chi|mua|lấy|đặt|giá|cọc|giao|\d|\+84|$))/i,
    /(?:anh|chị|chi|em)\s+([A-ZÀ-Ỹa-zà-ỹ\s]{2,26}?)(?=\s+(?:số|sdt|sđt|điện thoại|zalo|địa chỉ|dia chi|mua|lấy|đặt|giá|cọc|giao|\d|\+84|$))/i,
  ];

  for (const pat of patterns) {
    const m = text.match(pat);
    if (m && m[1]) {
      const cleaned = cleanNameCandidate(m[1]);
      if (cleaned.length >= 2) {
        return cleaned
          .split(' ')
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ');
      }
    }
  }
  return '';
}

function extractAddress(text: string): string {
  const match = text.match(
    /(?:địa chỉ|dia chi|ở|o|giao tới|giao đến|giao den|ship tới|ship đến)\s+([^,.]+(?:,\s*[^,.]+){0,3})/i
  );
  if (!match || !match[1]) return '';
  const candidate = match[1]
    .replace(/\b(giá|gia|cọc|coc|thanh toán|giao ngày|hẹn giao)\b.*$/i, '')
    .trim();
  if (candidate.length < 4) return '';
  return candidate;
}

function matchProductFromInventoryOrText(
  text: string,
  inventory: InventoryItem[]
): { productName: string; productImage?: string; matchedItem?: InventoryItem; priceHint?: number } {
  const normText = removeVietnameseDiacritics(text).toLowerCase();

  let bestItem: InventoryItem | undefined;
  let bestScore = 0;

  for (const item of inventory || []) {
    const normItemName = removeVietnameseDiacritics(item.name || '').toLowerCase().trim();
    if (!normItemName) continue;

    if (normText.includes(normItemName)) {
      const score = normItemName.length + 20;
      if (score > bestScore) {
        bestScore = score;
        bestItem = item;
      }
      continue;
    }

    const tokens = normItemName.split(/\s+/).filter((t) => t.length >= 2);
    if (tokens.length > 0) {
      const hitCount = tokens.filter((t) => normText.includes(t)).length;
      const ratio = hitCount / tokens.length;
      if (ratio >= 0.6 && hitCount * 5 > bestScore) {
        bestScore = hitCount * 5;
        bestItem = item;
      }
    }
  }

  if (bestItem) {
    return {
      productName: bestItem.name,
      productImage: bestItem.imageUrl,
      matchedItem: bestItem,
      priceHint: bestItem.price > 0 ? bestItem.price : undefined,
    };
  }

  const prodMatch = text.match(
    /(?:mua|lấy|lay|đặt|dat|máy|may|sản phẩm|san pham)\s+([A-ZÀ-Ỹa-zà-ỹ0-9\s\-]{2,45}?)(?=\s+(?:giá|gia|tổng|tong|cọc|coc|thanh toán|số|sdt|sđt|zalo|địa chỉ|dia chi|giao|$))/i
  );
  if (prodMatch && prodMatch[1]) {
    const rawProd = prodMatch[1].trim();
    const formattedProd = rawProd.toLowerCase().startsWith('máy')
      ? rawProd
      : `Máy ${rawProd}`;
    return {
      productName: formattedProd.charAt(0).toUpperCase() + formattedProd.slice(1),
    };
  }

  return { productName: '' };
}

function extractMoneyAmount(text: string, keywords: string[]): number | undefined {
  const joinedKeys = keywords.join('|');
  const pattern = new RegExp(
    `(?:${joinedKeys})\\s*(?:là|khoảng|tầm|bằng|:)?\\s*(\\d+(?:[.,]\\d+)?\\s*(?:tỷ|ty|triệu|trieu|tr|m|nghìn|nghin|k)?(?:\\s*\\d+(?:[.,]\\d+)?\\s*(?:trăm|tram|nghìn|nghin|k))?)`,
    'i'
  );

  const match = text.match(pattern);
  if (!match || !match[1]) return undefined;

  const expr = match[1].trim().toLowerCase();
  const compoundMatch = expr.match(
    /^(\d+(?:[.,]\d+)?)\s*(?:triệu|trieu|tr)\s*(\d+(?:[.,]\d+)?)\s*(?:trăm|tram)?$/i
  );
  if (compoundMatch) {
    const mainTr = parseFloat(compoundMatch[1].replace(',', '.'));
    const subHundredK = parseFloat(compoundMatch[2].replace(',', '.'));
    if (Number.isFinite(mainTr) && Number.isFinite(subHundredK)) {
      return Math.round(mainTr * 1_000_000 + subHundredK * 100_000);
    }
  }

  const parsed = parseNumberInput(expr);
  return parsed > 0 ? parsed : undefined;
}

function extractDeliveryDate(text: string): string {
  const today = new Date();
  const lower = removeVietnameseDiacritics(text).toLowerCase();

  if (lower.includes('ngay mai') || lower.includes('sang mai') || lower.includes('chieu mai')) {
    const d = new Date(today);
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  }
  if (lower.includes('ngay kia') || lower.includes('mot')) {
    const d = new Date(today);
    d.setDate(d.getDate() + 2);
    return d.toISOString().slice(0, 10);
  }
  if (lower.includes('hom nay')) {
    return today.toISOString().slice(0, 10);
  }

  const dmyMatch = text.match(
    /(?:giao|hẹn|hen|ngày|ngay)\s+(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?/i
  );
  if (dmyMatch) {
    const day = Math.min(31, Math.max(1, parseInt(dmyMatch[1], 10)));
    const month = Math.min(12, Math.max(1, parseInt(dmyMatch[2], 10)));
    let year = dmyMatch[3] ? parseInt(dmyMatch[3], 10) : today.getFullYear();
    if (year < 100) year += 2000;
    const dt = new Date(year, month - 1, day);
    if (!Number.isNaN(dt.getTime())) {
      const yyyy = dt.getFullYear();
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const dd = String(dt.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }
  }

  return today.toISOString().slice(0, 10);
}

export function parseVoiceOrderUtterance(
  transcript: string,
  inventory: InventoryItem[] = [],
  existingOrders: Order[] = []
): ParsedVoiceOrderResult {
  const cleanTranscript = (transcript || '').trim();
  const phones = extractVietnamesePhonesFromText(cleanTranscript);
  const primaryPhone = phones[0] || '';

  const customerName = extractCustomerName(cleanTranscript);
  const address = extractAddress(cleanTranscript);
  const prodInfo = matchProductFromInventoryOrText(cleanTranscript, inventory);

  const explicitTotal = extractMoneyAmount(cleanTranscript, [
    'tổng tiền',
    'tong tien',
    'tổng',
    'tong',
    'giá',
    'gia',
    'thành tiền',
    'thanh tien',
    'đơn giá',
    'don gia',
  ]);

  const depositExplicitNone =
    /\b(chưa cọc|chua coc|không cọc|khong coc|0 đồng cọc|0d coc)\b/i.test(cleanTranscript);

  const explicitDeposit = depositExplicitNone
    ? 0
    : extractMoneyAmount(cleanTranscript, [
        'đặt cọc',
        'dat coc',
        'cọc trước',
        'coc truoc',
        'tiền cọc',
        'tien coc',
        'cọc',
        'coc',
      ]);

  const shippingFee =
    extractMoneyAmount(cleanTranscript, ['tiền ship', 'tien ship', 'phí ship', 'phi ship', 'ship']) ||
    0;

  const totalPrice = explicitTotal ?? prodInfo.priceHint ?? 0;
  const depositAmount =
    explicitDeposit !== undefined
      ? explicitDeposit
      : depositExplicitNone
        ? 0
        : totalPrice > 0
          ? 0
          : 0;

  const lowerNorm = removeVietnameseDiacritics(cleanTranscript).toLowerCase();
  const depositMethod: PaymentMethod =
    lowerNorm.includes('coc') &&
    (lowerNorm.includes('chuyen khoan') ||
      lowerNorm.includes('ck') ||
      lowerNorm.includes('bank') ||
      lowerNorm.includes('ngan hang'))
      ? 'transfer'
      : 'cash';

  let remainingMethod: RemainingMethod = 'cash';
  if (lowerNorm.includes('cod') || lowerNorm.includes('thu ho')) {
    remainingMethod = 'cod';
  } else if (
    lowerNorm.includes('chuyen khoan') ||
    lowerNorm.includes('ck') ||
    lowerNorm.includes('chuyen tien')
  ) {
    remainingMethod = 'transfer';
  }

  const deliveryDate = extractDeliveryDate(cleanTranscript);

  const missingFields: Array<'customerName' | 'productName' | 'totalPrice' | 'depositAmount'> = [];
  if (!customerName) missingFields.push('customerName');
  if (!prodInfo.productName) missingFields.push('productName');
  if (!totalPrice || totalPrice <= 0) missingFields.push('totalPrice');
  if (explicitDeposit === undefined && !depositExplicitNone && totalPrice > 0) {
    missingFields.push('depositAmount');
  }

  const orderCode = generateOrderCode(existingOrders);

  const draft: VoiceOrderDraft = {
    id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    customerName,
    phone: primaryPhone,
    address,
    productName: prodInfo.productName,
    productImage: prodInfo.productImage,
    totalPrice,
    depositAmount,
    depositExplicitNone,
    depositMethod,
    remainingMethod,
    shippingFee,
    deliveryDate,
    notes: cleanTranscript,
    missingFields,
  };

  const filledCount =
    (customerName ? 1 : 0) +
    (prodInfo.productName ? 1 : 0) +
    (totalPrice > 0 ? 1 : 0) +
    (primaryPhone ? 1 : 0);

  const confidence: 'high' | 'medium' | 'low' =
    filledCount >= 3 ? 'high' : filledCount >= 2 ? 'medium' : 'low';

  return {
    draft,
    matchedInventory: prodInfo.matchedItem,
    confidence,
  };
}

export function parseBankOrZaloTransferAlert(params: {
  id: string;
  packageName?: string;
  appName?: string;
  sender: string;
  message: string;
}): ParsedTransferAlert | null {
  const combined = `${params.sender || ''} ${params.message || ''}`.trim();
  if (!combined) return null;

  const lower = removeVietnameseDiacritics(combined).toLowerCase();
  const isBankApp =
    /bank|vcb|vietcombank|momo|zalopay|vnpay|techcombank|vietin|bidv|acb|mb|sacombank|tpbank|agribank/i.test(
      `${params.packageName || ''} ${params.appName || ''} ${params.sender || ''}`
    );

  const hasMoneySignal =
    /\+\s*[\d.,]+\s*(?:vnd|đ|d|k|tr|trieu|triệu)?/i.test(combined) ||
    /(?:nhan tien|chuyen tien|bien dong so du|thanh cong|da nhan|coc|dat coc|ck)/i.test(
      lower
    );

  if (!isBankApp && !hasMoneySignal) {
    return null;
  }

  const amountMatch =
    combined.match(/\+\s*([\d.,]+)\s*(?:vnd|đ|d)?/i) ||
    combined.match(
      /(?:nhận|nhan|chuyển|chuyen|số tiền|so tien|cọc|coc)\s*:?\s*([\d.,]+\s*(?:tỷ|ty|triệu|trieu|tr|k)?)/i
    );

  const amount = amountMatch ? parseNumberInput(amountMatch[1]) : 0;
  if (amount <= 0) return null;

  const phones = extractVietnamesePhonesFromText(combined);
  const phone = phones[0] ? normalizeVietnamesePhone(phones[0]) : undefined;

  const nameMatch = combined.match(
    /(?:từ|tu|nguoi chuyen|người chuyển|khách|khach|bởi|boi)\s+([A-ZÀ-Ỹa-zà-ỹ\s]{2,28}?)(?=\s+(?:chuyển|chuyen|ck|nd|nội dung|noi dung|số|sdt|sđt|\+84|0\d{8,9}|$))/i
  );
  const customerName = nameMatch?.[1]
    ? cleanNameCandidate(nameMatch[1])
    : params.sender || 'Khách chuyển khoản';

  const bankMatch = combined.match(
    /\b(VCB|Vietcombank|MB|MBBank|ACB|Techcombank|TCB|VietinBank|BIDV|Sacombank|TPBank|VPBank|Agribank|MoMo|ZaloPay)\b/i
  );

  return {
    id: params.id,
    source: /zalo/i.test(`${params.packageName || ''} ${params.appName || ''}`)
      ? 'zalo'
      : 'bank',
    senderRaw: params.sender || params.appName || 'Thông báo',
    customerName: customerName || 'Khách chuyển khoản',
    phone,
    amount,
    bankName: bankMatch ? bankMatch[1].toUpperCase() : params.appName,
    noteContent: params.message || '',
    notificationId: params.id,
  };
}

