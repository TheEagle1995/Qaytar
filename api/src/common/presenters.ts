import { CollectorProfile, User } from '../generated/prisma/client';
import { RULES } from '../config/business-rules';

export function ratingOf(u: Pick<User, 'ratingSum' | 'ratingCount'>): { avg: number | null; count: number } {
  return { avg: u.ratingCount ? Math.round((u.ratingSum / u.ratingCount) * 10) / 10 : null, count: u.ratingCount };
}

/** Topshiruvchiga ko'rsatiladigan yig'uvchi kartasi — ishonch signallari bilan */
export function presentCollector(p: CollectorProfile, u: Pick<User, 'ratingSum' | 'ratingCount'>) {
  const weightRatio = p.weightRatioCount ? p.weightRatioSum / p.weightRatioCount : null;
  return {
    id: p.userId,
    displayName: p.displayName,
    kind: p.kind,
    companyName: p.companyName,
    vehicle: p.vehicle,
    verified: p.verificationStatus === 'VERIFIED',
    rating: ratingOf(u),
    completedDeals: p.completedDeals,
    noShowCount: p.noShowCount,
    priceCutCount: p.priceCutCount,
    weightFlag:
      weightRatio !== null && p.weightRatioCount >= RULES.trust.weightRatioMinSamples && weightRatio < RULES.trust.weightRatioFlag,
  };
}

export const decimalToNumber = (d: { toNumber(): number } | number | null | undefined): number | null =>
  d === null || d === undefined ? null : typeof d === 'number' ? d : d.toNumber();
