import { haversineMeters, roundCoord } from './geo';
import { lineAmount } from './money';
import { quantile } from './stats';
import { tashkentDateParts, tashkentLocalToUtc } from './time';

describe('money', () => {
  it('avoids float drift', () => {
    expect(lineAmount(0.1 + 0.2, 1000)).toBe(300);
    expect(lineAmount(12.35, 1500)).toBe(18525);
    expect(lineAmount(0, 9999)).toBe(0);
  });
});

describe('geo', () => {
  it('haversine ~ known distance (Amir Temur xiyoboni → Chorsu ≈ 3.9 km)', () => {
    const d = haversineMeters(41.3111, 69.2797, 41.3264, 69.2349);
    expect(d).toBeGreaterThan(3500);
    expect(d).toBeLessThan(4200);
  });
  it('rounds coordinates for feed privacy', () => {
    expect(roundCoord(41.311187, 3)).toBe(41.311);
  });
});

describe('stats', () => {
  it('quantile matches percentile_cont', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([10], 0.9)).toBe(10);
  });
});

describe('Tashkent time', () => {
  it('converts local window to UTC (UTC+5)', () => {
    expect(tashkentLocalToUtc('2026-12-10', 600).toISOString()).toBe('2026-12-10T05:00:00.000Z');
  });
  it('weekday rolls over at local midnight', () => {
    // 2026-12-13 20:00Z = 2026-12-14 01:00 Toshkent = Dushanba
    expect(tashkentDateParts(new Date('2026-12-13T20:00:00Z'))).toEqual({ ymd: '2026-12-14', weekday: 1 });
  });
});
