
}

import { Order, RemainingMethod } from '../types/app';

export function formatVND(amount: number): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${num.toLocaleString('vi-VN')} đ`;
}

export function formatCurrencyCompact(amount: number): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(2).replace('.', ',')} tỷ`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace('.', ',')} tr`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)}k`;
  }
  return `${num.toLocaleString('vi-VN')} đ`;
}

export function normalizeVietnamesePhone(raw: string): string {
  if (!raw) return '';
  let cleaned = String(raw).replace(/[^\d+]/g, '');

  if (cleaned.startsWith('0084')) {
    cleaned = '0' + cleaned.slice(4);
  } else if (cleaned.startsWith('+84')) {
    cleaned = '0' + cleaned.slice(3);
  } else if (cleaned.startsWith('84') && cleaned.length >= 10 && cleaned.length <= 12) {
    const candidate = '0' + cleaned.slice(2);
    if (/^0\d{8,10}$/.test(candidate)) {
      cleaned = candidate;
    }
  }

  cleaned = cleaned.replace(/\+/g, '');
  return cleaned;
}

export function formatVietnamesePhoneDisplay(raw: string): string {
  const norm = normalizeVietnamesePhone(raw);
  if (!norm) return '';
  if (norm.length === 10) {
    return `${norm.slice(0, 4)} ${norm.slice(4, 7)} ${norm.slice(7)}`;
  }
  if (norm.length === 11) {
    return `${norm.slice(0, 4)} ${norm.slice(4, 7)} ${norm.slice(7)}`;
  }
  return norm;
}

export function extractVietnamesePhonesFromText(text: string): string[] {
  if (!text) return [];
  const matches: string[] = [];
  const regex = /(?:\+84|0084|84|0)[\s.-]?\d[\d\s.-]{7,13}/g;
  const found = text.match(regex) || [];

  for (const item of found) {
    const normalized = normalizeVietnamesePhone(item);
    if (/^0(?:3|5|7|8|9|2)\d{7,9}$/.test(normalized) && !matches.includes(normalized)) {
      matches.push(normalized);
    }
  }
  return matches;
}

export function isValidVietnamesePhone(raw: string): boolean {
  const normalized = normalizeVietnamesePhone(raw);
  return /^0(?:3|5|7|8|9|2)\d{7,9}$/.test(normalized);
}

export function buildZaloDeepLink(phoneOrId: string, prefillText?: string): string {
  const normalized = normalizeVietnamesePhone(phoneOrId);
  const target = normalized || (phoneOrId || '').trim();
  const encodedText = prefillText ? `?text=${encodeURIComponent(prefillText)}` : '';
  if (!target) return `https://zalo.me${encodedText}`;
  return `https://zalo.me/${encodeURIComponent(target)}${encodedText}`;
}

export function parseNumberInput(val: string | number): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0;
  }
  if (!val) return 0;
  const rawStr = String(val).trim().toLowerCase();
  if (!rawStr) return 0;

  // Hỗ trợ viết tắt kiểu 15tr, 2.5tr, 500k, 1t2, 2ty
  const tyMatch = rawStr.match(/^(\d+(?:[.,]\d+)?)\s*(?:tỷ|ty|b)\b/);
  if (tyMatch) {
    const n = parseFloat(tyMatch[1].replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n * 1_000_000_000) : 0;
  }

  const trMatch = rawStr.match(/^(\d+(?:[.,]\d+)?)\s*(?:triệu|trieu|tr|m)\b/);
  if (trMatch) {
    const n = parseFloat(trMatch[1].replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n * 1_000_000) : 0;
  }

  const kMatch = rawStr.match(/^(\d+(?:[.,]\d+)?)\s*(?:nghìn|nghin|k)\b/);
  if (kMatch) {
    const n = parseFloat(kMatch[1].replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n * 1_000) : 0;
  }

  const digitsOnly = rawStr.replace(/[^\d]/g, '');
  if (!digitsOnly) return 0;
  const parsed = Number(digitsOnly);
  return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0;
}

export function formatDateVi(isoOrDate: string | Date): string {
  try {
    const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return String(isoOrDate || '');
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return String(isoOrDate || '');
  }
}

export function formatDateTimeVi(isoOrDate: string | Date): string {
  try {
    const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return String(isoOrDate || '');
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(isoOrDate || '');
  }
}

export function formatTimeOnlyVi(isoOrDate: string | Date): string {
  try {
    const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return String(isoOrDate || '');
    return d.toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(isoOrDate || '');
  }
}

export function toDateInputValue(isoOrDate?: string | Date): string {
  try {
    const d = isoOrDate ? (isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate)) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  } catch {
    return '';
  }
}

export function formatDDMMYYYY(dateInput: Date = new Date()): string {
  const dd = String(dateInput.getDate()).padStart(2, '0');
  const mm = String(dateInput.getMonth() + 1).padStart(2, '0');
  const yyyy = String(dateInput.getFullYear());
  return `${dd}${mm}${yyyy}`;
}

export function formatYYYYMMDD(dateInput: Date = new Date()): string {
  const dd = String(dateInput.getDate()).padStart(2, '0');
  const mm = String(dateInput.getMonth() + 1).padStart(2, '0');
  const yyyy = String(dateInput.getFullYear());
  return `${yyyy}-${mm}-${dd}`;
}

export function generateOrderCode(existingOrders: Order[] = []): string {
  const now = new Date();
  const prefix = `VL${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}${String(now.getDate()).padStart(2, '0')}`;

  const matchingCount = existingOrders.filter((o) =>
    (o.orderCode || '').startsWith(prefix)
  ).length;
  const seq = String(matchingCount + 1).padStart(2, '0');
  return `${prefix}-${seq}`;
}

export function computeOrderRemaining(
  totalPrice: number,
  depositAmount: number,
  shippingFee: number = 0
): number {
  const total = Math.max(0, Math.round(totalPrice || 0));
  const deposit = Math.max(0, Math.round(depositAmount || 0));
  const ship = Math.max(0, Math.round(shippingFee || 0));
  return Math.max(0, total + ship - deposit);
}

export function computeOrderStatus(
  totalPrice: number,
  depositAmount: number,
  shippingFee: number = 0
): 'paid' | 'partial' | 'pending' {
  const remaining = computeOrderRemaining(totalPrice, depositAmount, shippingFee);
  if (remaining <= 0 && (totalPrice > 0 || depositAmount > 0)) {
    return 'paid';
  }
  if (depositAmount > 0) {
    return 'partial';
  }
  return 'pending';
}

export function formatRemainingMethodLabel(method: RemainingMethod | string): string {
  switch (method) {
    case 'cash':
      return 'Tiền mặt';
    case 'transfer':
      return 'Chuyển khoản';
    case 'cod':
      return 'Thu hộ (COD)';
    default:
      return String(method || 'Tiền mặt');
  }
}

export function formatOrderStatusLabel(status: Order['status']): {
  label: string;
  tone: 'success' | 'warning' | 'neutral';
} {
  switch (status) {
    case 'paid':
      return { label: 'Đã thanh toán đủ', tone: 'success' };
    case 'partial':
      return { label: 'Đã cọc / Còn nợ', tone: 'warning' };
    case 'pending':
    default:
      return { label: 'Chờ thanh toán', tone: 'neutral' };
  }
}

export function removeVietnameseDiacritics(str: string): string {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function sanitizeFileName(rawName: string, fallback: string = 'file'): string {
  const clean = removeVietnameseDiacritics(rawName || '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean || fallback;
}
