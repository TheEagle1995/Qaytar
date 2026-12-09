/** Summa = round(kg × narx). Butun so'm, kg 2 xonali. Float xatosini oldini olish uchun tiyinda hisoblanadi. */
export function lineAmount(weightKg: number, pricePerKg: number): number {
  const centiKg = Math.round(weightKg * 100);
  return Math.round((centiKg * pricePerKg) / 100);
}
