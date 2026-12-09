import { RULES } from '../config/business-rules';

const OFFSET_MS = RULES.TZ_OFFSET_MIN * 60_000;

/** Toshkent mahalliy sanasi (YYYY-MM-DD) va hafta kuni (1=Du..7=Ya) */
export function tashkentDateParts(utc: Date): { ymd: string; weekday: number } {
  const local = new Date(utc.getTime() + OFFSET_MS);
  const ymd = local.toISOString().slice(0, 10);
  const js = local.getUTCDay(); // 0=Ya
  return { ymd, weekday: js === 0 ? 7 : js };
}

/** Mahalliy sana + kun boshidan daqiqa → UTC Date */
export function tashkentLocalToUtc(ymd: string, minuteOfDay: number): Date {
  const midnightLocalAsUtc = Date.parse(`${ymd}T00:00:00.000Z`);
  return new Date(midnightLocalAsUtc + minuteOfDay * 60_000 - OFFSET_MS);
}

export function addHours(d: Date, h: number): Date {
  return new Date(d.getTime() + h * 3_600_000);
}

export function addMinutes(d: Date, m: number): Date {
  return new Date(d.getTime() + m * 60_000);
}
