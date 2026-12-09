import type { DealStatus, OfferStatus, QuantityUnit, RequestStatus, VehicleType, VerificationStatus } from '../api/types';

export const som = (n: number | null | undefined) =>
  n == null ? '—' : `${Math.round(n).toLocaleString('ru-RU').replace(/ /g, ' ')} so'm`;

export const kg = (n: number | null | undefined) => (n == null ? '—' : `${(Math.round(n * 100) / 100).toLocaleString('ru-RU')} kg`);

export const distance = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

const pad = (n: number) => String(n).padStart(2, '0');
const DAYS = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];

export function time(iso: string) {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function day(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date(Date.now() + 86_400_000);
  if (d.toDateString() === today.toDateString()) return 'Bugun';
  if (d.toDateString() === tomorrow.toDateString()) return 'Ertaga';
  return `${DAYS[d.getDay()]}, ${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
}

export const windowText = (start: string, end: string) => `${day(start)} ${time(start)}–${time(end)}`;

export function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'hozirgina';
  if (s < 3600) return `${Math.floor(s / 60)} daqiqa oldin`;
  if (s < 86400) return `${Math.floor(s / 3600)} soat oldin`;
  return day(iso);
}

export const UNIT_LABEL: Record<QuantityUnit, string> = { KG: 'kg', BAG: 'qop', BOX: 'quti', PIECE: 'dona' };
export const UNIT_HINT: Record<QuantityUnit, string> = { KG: '', BAG: '≈5 kg', BOX: '≈0.5 kg', PIECE: '≈30 g' };

export const VEHICLE_LABEL: Record<VehicleType, string> = { CART: 'Aravacha', CAR: 'Yengil mashina', VAN: 'Damas / Labo', TRUCK: 'Yuk mashinasi' };

export const DEAL_STATUS: Record<DealStatus, { label: string; tone: 'info' | 'warn' | 'ok' | 'bad' | 'muted' }> = {
  ACCEPTED: { label: 'Qabul qilindi', tone: 'info' },
  EN_ROUTE: { label: 'Yo\'lda', tone: 'info' },
  ARRIVED: { label: 'Yetib keldi', tone: 'info' },
  WEIGHED: { label: 'Tortildi — tasdiq kutilmoqda', tone: 'warn' },
  COMPLETED: { label: 'Yakunlandi', tone: 'ok' },
  CANCELLED: { label: 'Bekor qilindi', tone: 'muted' },
  NO_SHOW: { label: 'Kelmadi', tone: 'bad' },
  DISPUTED: { label: 'Nizo', tone: 'bad' },
};

export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: 'info' | 'warn' | 'ok' | 'bad' | 'muted' }> = {
  OPEN: { label: 'Takliflar kutilmoqda', tone: 'info' },
  MATCHED: { label: 'Yig\'uvchi tanlandi', tone: 'ok' },
  EXPIRED: { label: 'Muddati tugadi', tone: 'muted' },
  CANCELLED: { label: 'Bekor qilindi', tone: 'muted' },
};

export const OFFER_STATUS: Record<OfferStatus, string> = {
  PENDING: 'Javob kutilmoqda',
  ACCEPTED: 'Qabul qilindi',
  REJECTED: 'Boshqasi tanlandi',
  WITHDRAWN: 'Qaytarib olindi',
  EXPIRED: 'Muddati tugadi',
};

export const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  NONE: 'Hujjatlar yuborilmagan',
  PENDING: 'Hujjatlar tekshirilmoqda',
  VERIFIED: 'Tasdiqlangan',
  REJECTED: 'Rad etilgan',
};

export const SUPPLIER_TAGS: Record<string, string> = {
  ON_TIME: 'O\'z vaqtida keldi',
  FAIR_WEIGHT: 'Tarozi halol',
  POLITE: 'Xushmuomala',
  LATE: 'Kechikdi',
  WEIGHT_DOUBT: 'Vazn shubhali',
  PRICE_DROPPED: 'Narxni tushirdi',
  RUDE: 'Qo\'pol',
};

export const COLLECTOR_TAGS: Record<string, string> = {
  ACCURATE_DESCRIPTION: 'Tavsif to\'g\'ri',
  READY_ON_TIME: 'Tayyor turdi',
  POLITE: 'Xushmuomala',
  NOT_AS_DESCRIBED: 'Tavsifga mos emas',
  MADE_WAIT: 'Kuttirdi',
  RUDE: 'Qo\'pol',
};

export const DISPUTE_REASONS: Record<string, string> = {
  WEIGHT_MISMATCH: 'Vazn noto\'g\'ri',
  PRICE_CHANGED: 'Narx o\'zgartirildi',
  NOT_PAID: 'Pul to\'lanmadi',
  NO_SHOW: 'Kelmadi',
  BEHAVIOR: 'Xulq-atvor',
  OTHER: 'Boshqa',
};

/** Telefon kiritish: "90 123 45 67" → "+998901234567" */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  const local = digits.startsWith('998') ? digits.slice(3) : digits;
  return local.length === 9 ? `+998${local}` : null;
}

export function formatPhone(p: string) {
  const d = p.replace(/\D/g, '').slice(3);
  return `+998 ${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 7)} ${d.slice(7, 9)}`;
}

export const toLocalInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
