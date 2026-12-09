import { Injectable } from '@nestjs/common';
import { RULES } from '../config/business-rules';
import { PrismaService } from '../prisma/prisma.service';

export interface ReferencePrice {
  materialId: string;
  median: number | null;
  low: number | null; // p10
  high: number | null; // p90
  samples: number;
  /** COMPUTED — hududdagi faol yig'uvchilar medianasi; SEED — qo'lda kiritilgan taxminiy narx; NONE — ma'lumot yo'q */
  source: 'COMPUTED' | 'SEED' | 'NONE';
  seedUpdatedAt?: Date;
}

interface Row {
  materialId: string;
  median: number;
  low: number;
  high: number;
  samples: number;
}

/**
 * Narx shaffofligi. Platforma narx belgilamaydi — faqat bozorni ko'rsatadi.
 * "Tuman" o'rniga nuqtaga xizmat ko'rsatadigan yig'uvchilar olinadi (ST_DWithin + har birining radiusi):
 * poligon chegaralarisiz aniqroq va topshiruvchi aynan kimdan taklif olishi mumkinligini aks ettiradi.
 */
@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  async referenceAt(lat: number, lng: number): Promise<Map<string, ReferencePrice>> {
    const [rows, seeds, materials] = await Promise.all([
      this.prisma.$queryRaw<Row[]>`
        SELECT cp."materialId",
               percentile_cont(0.5) WITHIN GROUP (ORDER BY cp."pricePerKg")::float8 AS median,
               percentile_cont(0.1) WITHIN GROUP (ORDER BY cp."pricePerKg")::float8 AS low,
               percentile_cont(0.9) WITHIN GROUP (ORDER BY cp."pricePerKg")::float8 AS high,
               count(*)::int AS samples
        FROM collector_prices cp
        JOIN collector_profiles c ON c."userId" = cp."collectorId"
        JOIN users u ON u.id = c."userId"
        WHERE c."verificationStatus" = 'VERIFIED'
          AND u.status = 'ACTIVE'
          AND ST_DWithin(c."baseLocation", ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, c."serviceRadiusM")
        GROUP BY cp."materialId"`,
      this.prisma.seedPrice.findMany(),
      this.prisma.material.findMany({ where: { active: true }, select: { id: true } }),
    ]);

    const computed = new Map(rows.map((r) => [r.materialId, r]));
    const seedMap = new Map(seeds.map((s) => [s.materialId, s]));
    const out = new Map<string, ReferencePrice>();

    for (const { id } of materials) {
      const c = computed.get(id);
      if (c && c.samples >= RULES.pricing.minSamplesForComputed) {
        out.set(id, {
          materialId: id,
          median: Math.round(c.median),
          low: Math.round(c.low),
          high: Math.round(c.high),
          samples: c.samples,
          source: 'COMPUTED',
        });
        continue;
      }
      const s = seedMap.get(id);
      out.set(
        id,
        s
          ? { materialId: id, median: s.medianPerKg, low: s.minPerKg, high: s.maxPerKg, samples: c?.samples ?? 0, source: 'SEED', seedUpdatedAt: s.updatedAt }
          : { materialId: id, median: null, low: null, high: null, samples: c?.samples ?? 0, source: 'NONE' },
      );
    }
    return out;
  }

  /** Taklifdagi narxning medianaga nisbati va "o'rtachadan past" belgisi */
  static compare(price: number, ref: ReferencePrice | undefined) {
    if (!ref?.median) return { deviationPct: null, belowMedian: false };
    return {
      deviationPct: Math.round(((price - ref.median) / ref.median) * 100),
      belowMedian: price < ref.median * RULES.offer.belowMedianRatio,
    };
  }
}
