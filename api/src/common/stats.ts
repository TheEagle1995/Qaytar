/** Chiziqli interpolyatsiyali kvantil (PostgreSQL percentile_cont bilan bir xil). */
export function quantile(sortedAsc: number[], q: number): number {
  if (!sortedAsc.length) throw new Error('empty');
  const pos = (sortedAsc.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (pos - lo);
}
