const EARTH_RADIUS_M = 6_371_008.8;

export function haversineMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export function roundCoord(v: number, precision: number): number {
  const f = 10 ** precision;
  return Math.round(v * f) / f;
}

/** Toshkent viloyati atrofidagi oqilona chegara — noto'g'ri koordinatani erta rad etish uchun */
export const SERVICE_BOUNDS = { minLat: 40.8, maxLat: 41.7, minLng: 68.8, maxLng: 70.0 };

export function isWithinServiceBounds(lat: number, lng: number): boolean {
  return lat >= SERVICE_BOUNDS.minLat && lat <= SERVICE_BOUNDS.maxLat && lng >= SERVICE_BOUNDS.minLng && lng <= SERVICE_BOUNDS.maxLng;
}
