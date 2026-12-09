import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { RULES } from '../config/business-rules';
import { isWithinServiceBounds, roundCoord } from '../common/geo';
import { decimalToNumber } from '../common/presenters';
import { addHours, addMinutes } from '../common/time';
import { FilesService } from '../files/files.service';
import { Prisma } from '../generated/prisma/client';
import { RequestKind } from '../generated/prisma/enums';
import { PricingService } from '../pricing/pricing.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRequestDto, FeedQueryDto, RequestItemDto, WindowDto } from './requests.dto';

const MAX_OPEN_PER_SUPPLIER = 5;

export function estimateKg(item: Pick<RequestItemDto, 'estQuantity' | 'estUnit'>): number {
  return Math.round(item.estQuantity * RULES.unitToKg[item.estUnit] * 100) / 100;
}

export function validateWindow(w: WindowDto, now = new Date()): { start: Date; end: Date } {
  const start = new Date(w.windowStart);
  const end = new Date(w.windowEnd);
  if (start < addMinutes(now, -5)) throw new BadRequestException('Vaqt oralig\'i o\'tmishda bo\'lmasligi kerak');
  if (end.getTime() - start.getTime() < RULES.request.minWindowMinutes * 60_000)
    throw new BadRequestException(`Vaqt oralig'i kamida ${RULES.request.minWindowMinutes} daqiqa`);
  if (end > addHours(now, RULES.request.maxWindowDaysAhead * 24))
    throw new BadRequestException(`Ko'pi bilan ${RULES.request.maxWindowDaysAhead} kun oldinga`);
  return { start, end };
}

interface FeedRow {
  id: string;
  kind: RequestKind;
  lat: number;
  lng: number;
  windowStart: Date;
  windowEnd: Date;
  expiresAt: Date;
  note: string | null;
  createdAt: Date;
  distanceM: number;
  offerCount: number;
}

@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly pricing: PricingService,
  ) {}

  async create(supplierId: string, dto: CreateRequestDto) {
    if (!isWithinServiceBounds(dto.lat, dto.lng)) throw new BadRequestException('Manzil xizmat hududidan tashqarida');
    const { start, end } = validateWindow(dto);
    const ids = dto.items.map((i) => i.materialId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Material takrorlangan');
    if ((await this.prisma.material.count({ where: { id: { in: ids }, active: true } })) !== ids.length)
      throw new BadRequestException('Noma\'lum material');

    const open = await this.prisma.pickupRequest.count({ where: { supplierId, status: 'OPEN' } });
    if (open >= MAX_OPEN_PER_SUPPLIER) throw new BadRequestException(`Bir vaqtda ko'pi bilan ${MAX_OPEN_PER_SUPPLIER} ta ochiq so'rov`);

    await this.files.assertOwned(this.prisma, supplierId, dto.photoKeys, 'REQUEST_PHOTO');
    const now = new Date();
    const expiresAt = new Date(Math.min(end.getTime(), addHours(now, RULES.request.maxOpenHours).getTime()));

    const req = await this.prisma.pickupRequest.create({
      data: {
        supplierId,
        kind: dto.kind,
        lat: dto.lat,
        lng: dto.lng,
        addressText: dto.addressText.trim(),
        note: dto.note?.trim() || null,
        windowStart: start,
        windowEnd: end,
        expiresAt,
        items: {
          create: dto.items.map((i) => ({
            materialId: i.materialId,
            estQuantity: i.estQuantity,
            estUnit: i.estUnit,
            estKg: estimateKg(i),
          })),
        },
        photos: { create: [...new Set(dto.photoKeys)].map((fileKey) => ({ fileKey })) },
      },
      include: { items: true, photos: true },
    });
    return { ...this.present(req), estimate: await this.estimate(req) };
  }

  /** "Sizning 50 kg ≈ Z so'm" — hududiy mediana bo'yicha taxmin + kichik hajm ogohlantirishi */
  async estimate(req: { lat: number; lng: number; kind: RequestKind; items: { materialId: string; estKg: Prisma.Decimal }[] }) {
    const refs = await this.pricing.referenceAt(req.lat, req.lng);
    const totalKg = req.items.reduce((s, i) => s + i.estKg.toNumber(), 0);
    const lines = req.items.map((i) => {
      const ref = refs.get(i.materialId);
      const kg = i.estKg.toNumber();
      return {
        materialId: i.materialId,
        estKg: kg,
        reference: ref ?? null,
        approxLow: req.kind === 'SALE' && ref?.low != null ? Math.round(kg * ref.low) : null,
        approxHigh: req.kind === 'SALE' && ref?.high != null ? Math.round(kg * ref.high) : null,
      };
    });
    return {
      totalKg,
      smallVolumeWarning: totalKg < RULES.request.smallVolumeKg,
      lines,
    };
  }

  async listMine(supplierId: string) {
    const rows = await this.prisma.pickupRequest.findMany({
      where: { supplierId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        items: true,
        photos: true,
        deals: { select: { id: true, status: true }, orderBy: { createdAt: 'desc' }, take: 1 },
        _count: { select: { offers: true } },
      },
    });
    return rows.map((r) => ({ ...this.present(r), deal: r.deals[0] ?? null, offerCount: r._count.offers }));
  }

  async getForSupplier(supplierId: string, id: string) {
    const r = await this.prisma.pickupRequest.findUnique({
      where: { id },
      include: { items: true, photos: true, deals: { select: { id: true, status: true }, orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    if (!r) throw new NotFoundException('So\'rov topilmadi');
    if (r.supplierId !== supplierId) throw new ForbiddenException();
    return { ...this.present(r), deal: r.deals[0] ?? null, estimate: await this.estimate(r) };
  }

  async cancel(supplierId: string, id: string) {
    const res = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.pickupRequest.updateMany({
        where: { id, supplierId, status: 'OPEN' },
        data: { status: 'CANCELLED' },
      });
      if (updated.count === 0) throw new BadRequestException('Faqat ochiq so\'rovni bekor qilish mumkin');
      await tx.offer.updateMany({ where: { requestId: id, status: 'PENDING' }, data: { status: 'REJECTED' } });
      return { id, status: 'CANCELLED' };
    });
    return res;
  }

  /** Muddati o'tgan / kelmagan bitimdan keyin: elementlar va rasmlar nusxalanib yangi so'rov ochiladi */
  async repost(supplierId: string, id: string, window: WindowDto) {
    const old = await this.prisma.pickupRequest.findUnique({ where: { id }, include: { items: true, photos: true, deals: { orderBy: { createdAt: 'desc' }, take: 1 } } });
    if (!old) throw new NotFoundException('So\'rov topilmadi');
    if (old.supplierId !== supplierId) throw new ForbiddenException();
    const reusable = old.status === 'EXPIRED' || old.status === 'CANCELLED' || (old.status === 'MATCHED' && old.deals[0] && ['NO_SHOW', 'CANCELLED'].includes(old.deals[0].status));
    if (!reusable) throw new BadRequestException('Bu so\'rovni qayta joylab bo\'lmaydi');
    return this.create(supplierId, {
      kind: old.kind,
      lat: old.lat,
      lng: old.lng,
      addressText: old.addressText,
      note: old.note ?? undefined,
      windowStart: window.windowStart,
      windowEnd: window.windowEnd,
      items: old.items.map((i) => ({ materialId: i.materialId, estQuantity: i.estQuantity.toNumber(), estUnit: i.estUnit })),
      photoKeys: old.photos.map((p) => p.fileKey),
    });
  }

  /**
   * Yig'uvchi geo-lentasi. Filtrlar: ochiq, muddati o'tmagan, yig'uvchi radiusi ichida,
   * yig'uvchi narx qo'ygan kamida bitta material (FREE so'rovlar hammaga), hali taklif yubormagan.
   * Bitimgacha aniq manzil va telefon yashirin — koordinata ~110 m gacha yaxlitlanadi.
   */
  async feed(collectorId: string, q: FeedQueryDto) {
    const c = await this.prisma.collectorProfile.findUnique({ where: { userId: collectorId }, include: { user: true } });
    if (!c) throw new NotFoundException('Avval yig\'uvchi profilini yarating');
    if (c.verificationStatus !== 'VERIFIED') throw new ForbiddenException('Lenta faqat tasdiqlangan yig\'uvchilar uchun');
    if (c.user.status !== 'ACTIVE') throw new ForbiddenException('Hisob to\'xtatilgan');

    const hasPoint = q.lat !== undefined && q.lng !== undefined;
    const point = hasPoint
      ? Prisma.sql`ST_SetSRID(ST_MakePoint(${q.lng}, ${q.lat}), 4326)::geography`
      : Prisma.sql`(SELECT "baseLocation" FROM collector_profiles WHERE "userId" = ${collectorId}::uuid)`;
    const materialFilter = q.materialId
      ? Prisma.sql`AND EXISTS (SELECT 1 FROM pickup_request_items i WHERE i."requestId" = r.id AND i."materialId" = ${q.materialId})`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<FeedRow[]>`
      WITH p AS (SELECT ${point} AS g)
      SELECT r.id, r.kind, r.lat, r.lng, r."windowStart", r."windowEnd", r."expiresAt", r.note, r."createdAt",
             ST_Distance(r.location, p.g)::float8 AS "distanceM",
             (SELECT count(*)::int FROM offers o WHERE o."requestId" = r.id AND o.status = 'PENDING') AS "offerCount"
      FROM pickup_requests r, p
      WHERE r.status = 'OPEN'
        AND r."expiresAt" > now()
        AND r."supplierId" <> ${collectorId}::uuid
        AND ST_DWithin(r.location, p.g, ${c.serviceRadiusM})
        AND (
          r.kind = 'FREE' OR EXISTS (
            SELECT 1 FROM pickup_request_items i
            JOIN collector_prices cp ON cp."materialId" = i."materialId" AND cp."collectorId" = ${collectorId}::uuid
            WHERE i."requestId" = r.id)
        )
        AND NOT EXISTS (SELECT 1 FROM offers o WHERE o."requestId" = r.id AND o."collectorId" = ${collectorId}::uuid)
        ${materialFilter}
      ORDER BY "distanceM" ASC, r."createdAt" DESC
      LIMIT ${q.limit} OFFSET ${q.offset}`;

    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [items, photos] = await Promise.all([
      this.prisma.pickupRequestItem.findMany({ where: { requestId: { in: ids } } }),
      this.prisma.requestPhoto.findMany({ where: { requestId: { in: ids } } }),
    ]);
    const p = RULES.request.feedCoordPrecision;
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      approxLat: roundCoord(r.lat, p),
      approxLng: roundCoord(r.lng, p),
      distanceM: Math.round(r.distanceM),
      windowStart: r.windowStart,
      windowEnd: r.windowEnd,
      expiresAt: r.expiresAt,
      note: r.note,
      offerCount: r.offerCount,
      items: items
        .filter((i) => i.requestId === r.id)
        .map((i) => ({ materialId: i.materialId, estQuantity: decimalToNumber(i.estQuantity), estUnit: i.estUnit, estKg: decimalToNumber(i.estKg) })),
      photoKeys: photos.filter((ph) => ph.requestId === r.id).map((ph) => ph.fileKey),
    }));
  }

  present(r: {
    id: string; kind: RequestKind; status: string; lat: number; lng: number; addressText: string; note: string | null;
    windowStart: Date; windowEnd: Date; expiresAt: Date; createdAt: Date;
    items: { materialId: string; estQuantity: Prisma.Decimal; estUnit: string; estKg: Prisma.Decimal }[];
    photos: { fileKey: string }[];
  }) {
    return {
      id: r.id,
      kind: r.kind,
      status: r.status,
      lat: r.lat,
      lng: r.lng,
      addressText: r.addressText,
      note: r.note,
      windowStart: r.windowStart,
      windowEnd: r.windowEnd,
      expiresAt: r.expiresAt,
      createdAt: r.createdAt,
      items: r.items.map((i) => ({
        materialId: i.materialId,
        estQuantity: i.estQuantity.toNumber(),
        estUnit: i.estUnit,
        estKg: i.estKg.toNumber(),
      })),
      photoKeys: r.photos.map((p) => p.fileKey),
    };
  }
}
