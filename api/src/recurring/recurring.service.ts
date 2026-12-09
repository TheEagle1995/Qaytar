import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { isWithinServiceBounds } from '../common/geo';
import { addHours, tashkentDateParts, tashkentLocalToUtc } from '../common/time';
import { DealsService } from '../deals/deals.service';
import { Prisma } from '../generated/prisma/client';
import { QuantityUnit } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { estimateKg } from '../requests/requests.service';
import { CreateRecurringDto } from './recurring.dto';

interface StoredItem {
  materialId: string;
  estQuantity: number;
  estUnit: QuantityUnit;
}

/**
 * Do'konlar uchun haftalik olib ketish. Faqat kamida bitta yakunlangan bitimi bo'lgan juftlik uchun —
 * jadval ishonchli munosabatni avtomatlashtiradi, notanish yig'uvchiga "obuna" bermaydi.
 * Generator ertangi kun uchun so'rov (MATCHED) + bitim (ACCEPTED) yaratadi, narx — yig'uvchining joriy ro'yxati.
 */
@Injectable()
export class RecurringService {
  private readonly log = new Logger(RecurringService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly deals: DealsService,
  ) {}

  async create(supplierId: string, dto: CreateRecurringDto) {
    if (!isWithinServiceBounds(dto.lat, dto.lng)) throw new BadRequestException('Manzil xizmat hududidan tashqarida');
    if (dto.windowEndMin - dto.windowStartMin < 30) throw new BadRequestException('Vaqt oralig\'i kamida 30 daqiqa');
    const ids = dto.items.map((i) => i.materialId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Material takrorlangan');
    if ((await this.prisma.material.count({ where: { id: { in: ids }, active: true } })) !== ids.length)
      throw new BadRequestException('Noma\'lum material');

    const c = await this.prisma.collectorProfile.findUnique({ where: { userId: dto.collectorId } });
    if (!c || c.verificationStatus !== 'VERIFIED') throw new BadRequestException('Yig\'uvchi tasdiqlanmagan');
    const history = await this.prisma.deal.count({
      where: { supplierId, collectorId: dto.collectorId, status: 'COMPLETED' },
    });
    if (!history) throw new BadRequestException('Doimiy jadval uchun bu yig\'uvchi bilan kamida bitta yakunlangan bitim kerak');

    return this.prisma.recurringPickup.create({
      data: {
        supplierId,
        collectorId: dto.collectorId,
        weekday: dto.weekday,
        windowStartMin: dto.windowStartMin,
        windowEndMin: dto.windowEndMin,
        lat: dto.lat,
        lng: dto.lng,
        addressText: dto.addressText.trim(),
        items: dto.items as unknown as Prisma.InputJsonValue,
      },
    });
  }

  list(userId: string) {
    return this.prisma.recurringPickup.findMany({
      where: { OR: [{ supplierId: userId }, { collectorId: userId }], active: true },
      orderBy: { weekday: 'asc' },
    });
  }

  /** Har ikki tomon to'xtata oladi */
  async deactivate(userId: string, id: string) {
    const r = await this.prisma.recurringPickup.findUnique({ where: { id } });
    if (!r) throw new NotFoundException();
    if (r.supplierId !== userId && r.collectorId !== userId) throw new ForbiddenException();
    return this.prisma.recurringPickup.update({ where: { id }, data: { active: false } });
  }

  /** Idempotent: (recurringId, windowStart) unique + lastGeneratedFor. Cron bir necha marta ishlasa ham bitta bitim. */
  async generateForTomorrow(now = new Date()): Promise<number> {
    const { ymd, weekday } = tashkentDateParts(addHours(now, 24));
    const targetDate = new Date(`${ymd}T00:00:00.000Z`);
    const due = await this.prisma.recurringPickup.findMany({
      where: {
        active: true,
        weekday,
        OR: [{ lastGeneratedFor: null }, { lastGeneratedFor: { lt: targetDate } }],
      },
    });

    let created = 0;
    for (const r of due) {
      try {
        const ok = await this.generateOne(r, ymd, targetDate);
        if (ok) created++;
      } catch (e) {
        this.log.error(`recurring ${r.id} failed: ${(e as Error).message}`);
      }
    }
    return created;
  }

  private async generateOne(
    r: Prisma.RecurringPickupGetPayload<object>,
    ymd: string,
    targetDate: Date,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const mark = () => tx.recurringPickup.update({ where: { id: r.id }, data: { lastGeneratedFor: targetDate } });

      const collector = await tx.collectorProfile.findUnique({
        where: { userId: r.collectorId },
        include: { user: true, prices: true },
      });
      const supplier = await tx.user.findUniqueOrThrow({ where: { id: r.supplierId } });
      if (!collector || collector.verificationStatus !== 'VERIFIED' || collector.user.status !== 'ACTIVE' || supplier.status !== 'ACTIVE') {
        await mark();
        this.log.warn(`recurring ${r.id}: participant inactive, skipped`);
        return false;
      }

      const price = new Map(collector.prices.map((p) => [p.materialId, p.pricePerKg]));
      const items = (r.items as unknown as StoredItem[]).filter((i) => price.has(i.materialId));
      if (!items.length) {
        await mark();
        return false;
      }

      const windowStart = tashkentLocalToUtc(ymd, r.windowStartMin);
      const windowEnd = tashkentLocalToUtc(ymd, r.windowEndMin);
      const exists = await tx.pickupRequest.findUnique({
        where: { recurringId_windowStart: { recurringId: r.id, windowStart } },
      });
      if (exists) {
        await mark();
        return false;
      }

      const req = await tx.pickupRequest.create({
        data: {
          supplierId: r.supplierId,
          kind: 'SALE',
          status: 'MATCHED',
          lat: r.lat,
          lng: r.lng,
          addressText: r.addressText,
          windowStart,
          windowEnd,
          expiresAt: windowEnd,
          recurringId: r.id,
          items: {
            create: items.map((i) => ({ materialId: i.materialId, estQuantity: i.estQuantity, estUnit: i.estUnit, estKg: estimateKg(i) })),
          },
        },
        include: { items: true },
      });
      const deal = await tx.deal.create({
        data: {
          requestId: req.id,
          supplierId: r.supplierId,
          collectorId: r.collectorId,
          kind: 'SALE',
          items: {
            create: req.items.map((i) => ({ materialId: i.materialId, estKg: i.estKg, lockedPricePerKg: price.get(i.materialId)! })),
          },
        },
      });
      await this.deals.logEvent(tx, deal.id, null, 'RECURRING_GENERATED', null, 'ACCEPTED', { recurringId: r.id });
      await mark();
      return true;
    });
  }
}
