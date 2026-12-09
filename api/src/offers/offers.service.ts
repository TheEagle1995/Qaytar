import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { presentCollector } from '../common/presenters';
import { PricingService } from '../pricing/pricing.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime';
import { CreateOfferDto } from './offers.dto';

@Injectable()
export class OffersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly pricing: PricingService,
  ) {}

  /**
   * Taklif: so'rovdagi HAR bir material uchun narx (FREE — 0). Narx berilmasa profildagi narx ro'yxatidan olinadi.
   * Yig'uvchi tasdiqlangan, faol va so'rov uning radiusida bo'lishi shart.
   */
  async create(collectorId: string, requestId: string, dto: CreateOfferDto) {
    const c = await this.prisma.collectorProfile.findUnique({
      where: { userId: collectorId },
      include: { user: true, prices: true },
    });
    if (!c || c.verificationStatus !== 'VERIFIED') throw new ForbiddenException('Faqat tasdiqlangan yig\'uvchilar taklif yuboradi');
    if (c.user.status !== 'ACTIVE' || !c.isAvailable) throw new ForbiddenException('Profil faol emas');

    const req = await this.prisma.pickupRequest.findUnique({ where: { id: requestId }, include: { items: true } });
    if (!req || req.status !== 'OPEN' || req.expiresAt < new Date()) throw new BadRequestException('So\'rov ochiq emas');
    if (req.supplierId === collectorId) throw new BadRequestException('O\'z so\'rovingizga taklif berib bo\'lmaydi');

    const [{ inRange }] = await this.prisma.$queryRaw<{ inRange: boolean }[]>`
      SELECT ST_DWithin(r.location, c."baseLocation", c."serviceRadiusM") AS "inRange"
      FROM pickup_requests r, collector_profiles c
      WHERE r.id = ${requestId}::uuid AND c."userId" = ${collectorId}::uuid`;
    if (!inRange) throw new BadRequestException('So\'rov xizmat radiusingizdan tashqarida');

    const eta = new Date(dto.etaAt);
    if (eta > req.windowEnd || eta < new Date(Date.now() - 5 * 60_000))
      throw new BadRequestException('Kelish vaqti so\'rov oralig\'i ichida bo\'lishi kerak');

    const override = new Map((dto.prices ?? []).map((p) => [p.materialId, p.pricePerKg]));
    for (const id of override.keys())
      if (!req.items.some((i) => i.materialId === id)) throw new BadRequestException(`${id} so'rovda yo'q`);
    const listed = new Map(c.prices.map((p) => [p.materialId, p.pricePerKg]));

    const items = req.items.map((i) => {
      if (req.kind === 'FREE') return { materialId: i.materialId, pricePerKg: 0 };
      const price = override.get(i.materialId) ?? listed.get(i.materialId);
      if (price === undefined) throw new BadRequestException(`${i.materialId} uchun narx kerak`);
      return { materialId: i.materialId, pricePerKg: price };
    });

    try {
      const offer = await this.prisma.offer.create({
        data: { requestId, collectorId, etaAt: eta, message: dto.message?.trim() || null, items: { create: items } },
        include: { items: true },
      });
      this.realtime.emit([req.supplierId], 'offer.created', { requestId, offerId: offer.id });
      return offer;
    } catch (e: unknown) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('Bu so\'rovga allaqachon taklif yuborgansiz');
      throw e;
    }
  }

  async withdraw(collectorId: string, offerId: string) {
    const r = await this.prisma.offer.updateMany({
      where: { id: offerId, collectorId, status: 'PENDING' },
      data: { status: 'WITHDRAWN' },
    });
    if (!r.count) throw new BadRequestException('Faqat kutilayotgan taklifni qaytarib olish mumkin');
    return { id: offerId, status: 'WITHDRAWN' };
  }

  async listMine(collectorId: string) {
    return this.prisma.offer.findMany({
      where: { collectorId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { items: true, deal: { select: { id: true, status: true } } },
    });
  }

  /** Topshiruvchi uchun takliflar: medianadan farq, "o'rtachadan past" belgisi, taxminiy jami, ishonch kartasi */
  async listForRequest(supplierId: string, requestId: string) {
    const req = await this.prisma.pickupRequest.findUnique({ where: { id: requestId }, include: { items: true } });
    if (!req) throw new NotFoundException('So\'rov topilmadi');
    if (req.supplierId !== supplierId) throw new ForbiddenException();

    const [offers, refs] = await Promise.all([
      this.prisma.offer.findMany({
        where: { requestId, status: { in: ['PENDING', 'ACCEPTED'] } },
        include: { items: true, collector: { include: { user: true } } },
      }),
      this.pricingRefs(req.lat, req.lng),
    ]);
    const estKg = new Map(req.items.map((i) => [i.materialId, i.estKg.toNumber()]));

    return offers
      .map((o) => {
        const items = o.items.map((it) => ({
          materialId: it.materialId,
          pricePerKg: it.pricePerKg,
          median: refs.get(it.materialId)?.median ?? null,
          ...PricingService.compare(it.pricePerKg, refs.get(it.materialId)),
        }));
        return {
          id: o.id,
          status: o.status,
          etaAt: o.etaAt,
          message: o.message,
          createdAt: o.createdAt,
          collector: presentCollector(o.collector, o.collector.user),
          items,
          anyBelowMedian: items.some((i) => i.belowMedian),
          estimatedTotal: o.items.reduce((s, it) => s + Math.round((estKg.get(it.materialId) ?? 0) * it.pricePerKg), 0),
        };
      })
      .sort((a, b) => b.estimatedTotal - a.estimatedTotal || +a.etaAt - +b.etaAt);
  }

  private pricingRefs(lat: number, lng: number) {
    return this.pricing.referenceAt(lat, lng);
  }
}
