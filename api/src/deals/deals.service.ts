import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { RULES } from '../config/business-rules';
import { haversineMeters } from '../common/geo';
import { lineAmount } from '../common/money';
import { decimalToNumber, presentCollector, ratingOf } from '../common/presenters';
import { addHours, addMinutes } from '../common/time';
import { FilesService } from '../files/files.service';
import { Deal, DealItem, Prisma } from '../generated/prisma/client';
import { DealStatus } from '../generated/prisma/enums';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime';
import { allowedActions, DealAction, DealActor, InvalidTransitionError, nextStatus } from './deal-state-machine';
import { ArriveDto, CancelDto, WeighDto } from './deals.dto';
import { TrustService } from './trust.service';

type DealWithItems = Deal & { items: DealItem[] };

@Injectable()
export class DealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly trust: TrustService,
    private readonly files: FilesService,
    private readonly realtime: RealtimeService,
  ) {}

  // ───────────────────────────── Bitim yaratish ─────────────────────────────

  /**
   * Taklifni qabul qilish: so'rov qatori FOR UPDATE bilan qulflanadi (bir vaqtda ikki qabulni oldini oladi),
   * narx DealItem.lockedPricePerKg ga muzlatiladi, qolgan takliflar REJECTED.
   */
  async acceptOffer(supplierId: string, offerId: string) {
    const deal = await this.prisma.$transaction(async (tx) => {
      const offer = await tx.offer.findUnique({ where: { id: offerId }, include: { items: true } });
      if (!offer) throw new NotFoundException('Taklif topilmadi');

      const [req] = await tx.$queryRaw<{ id: string; supplierId: string; status: string; expiresAt: Date }[]>`
        SELECT id, "supplierId", status, "expiresAt" FROM pickup_requests WHERE id = ${offer.requestId}::uuid FOR UPDATE`;
      if (!req || req.supplierId !== supplierId) throw new ForbiddenException();
      if (req.status !== 'OPEN' || req.expiresAt < new Date()) throw new ConflictException('So\'rov endi ochiq emas');
      if (offer.status !== 'PENDING') throw new ConflictException('Taklif endi amalda emas');

      const collector = await tx.collectorProfile.findUnique({ where: { userId: offer.collectorId }, include: { user: true } });
      if (!collector || collector.verificationStatus !== 'VERIFIED' || collector.user.status !== 'ACTIVE')
        throw new ConflictException('Yig\'uvchi hozir faol emas');

      const request = await tx.pickupRequest.update({
        where: { id: req.id },
        data: { status: 'MATCHED' },
        include: { items: true },
      });
      await tx.offer.update({ where: { id: offer.id }, data: { status: 'ACCEPTED' } });
      await tx.offer.updateMany({
        where: { requestId: req.id, id: { not: offer.id }, status: 'PENDING' },
        data: { status: 'REJECTED' },
      });

      const price = new Map(offer.items.map((i) => [i.materialId, i.pricePerKg]));
      const created = await tx.deal.create({
        data: {
          requestId: req.id,
          offerId: offer.id,
          supplierId,
          collectorId: offer.collectorId,
          kind: request.kind,
          items: {
            create: request.items.map((i) => ({
              materialId: i.materialId,
              estKg: i.estKg,
              lockedPricePerKg: price.get(i.materialId) ?? 0,
            })),
          },
        },
      });
      await this.logEvent(tx, created.id, supplierId, 'OFFER_ACCEPTED', null, 'ACCEPTED', { offerId });
      return created;
    });
    this.notify(deal, 'ACCEPTED');
    return this.getForUser(supplierId, deal.id);
  }

  // ───────────────────────────── Holat o'tishlari ─────────────────────────────

  async startRoute(userId: string, dealId: string) {
    return this.run(userId, dealId, 'START_ROUTE', async () => ({ data: { enRouteAt: new Date() } }));
  }

  /** "Yetib keldim" — GPS manzilga 300 m ichida bo'lishi kerak (soxta "keldim"ga qarshi) */
  async arrive(userId: string, dealId: string, dto: ArriveDto) {
    return this.run(userId, dealId, 'ARRIVE', async (tx, deal) => {
      const req = await tx.pickupRequest.findUniqueOrThrow({ where: { id: deal.requestId } });
      const distance = Math.round(haversineMeters(dto.lat, dto.lng, req.lat, req.lng));
      if (distance > RULES.deal.arrivalRadiusM)
        throw new BadRequestException(`Manzilgacha ${distance} m. "Yetib keldim" ${RULES.deal.arrivalRadiusM} m ichida bosiladi`);
      return { data: { arrivedAt: new Date() }, payload: { lat: dto.lat, lng: dto.lng, distanceM: distance } };
    });
  }

  /**
   * Tortish: har material uchun kg (0 = olinmadi). Narx qulfdan; yig'uvchi narxni OSHIRISHI mumkin,
   * PASAYTIRISHI esa topshiruvchining qayta tasdig'ini talab qiladi (priceChangePending).
   * SALE bitimida tarozi rasmi majburiy.
   */
  async weigh(userId: string, dealId: string, dto: WeighDto) {
    return this.run(userId, dealId, 'WEIGH', async (tx, deal) => {
      if (deal.kind === 'SALE' && !dto.scalePhotoKey) throw new BadRequestException('Tarozi ko\'rsatkichi rasmi majburiy');
      if (dto.scalePhotoKey) await this.files.assertOwned(tx, userId, [dto.scalePhotoKey], 'SCALE_PHOTO');

      const input = new Map(dto.items.map((i) => [i.materialId, i]));
      if (input.size !== dto.items.length) throw new BadRequestException('Material takrorlangan');
      if (input.size !== deal.items.length || deal.items.some((i) => !input.has(i.materialId)))
        throw new BadRequestException('Bitimdagi har bir material uchun vazn kiriting (olinmagani uchun 0)');

      let total = 0;
      let priceCut = false;
      for (const item of deal.items) {
        const w = input.get(item.materialId)!;
        const finalPrice = deal.kind === 'FREE' ? 0 : (w.pricePerKg ?? item.lockedPricePerKg);
        if (finalPrice < item.lockedPricePerKg) priceCut = true;
        const amount = lineAmount(w.weightKg, finalPrice);
        total += amount;
        await tx.dealItem.update({
          where: { id: item.id },
          data: { weightKg: w.weightKg, finalPricePerKg: finalPrice, amount },
        });
      }
      if (deal.items.every((i) => input.get(i.materialId)!.weightKg === 0))
        throw new BadRequestException('Hech narsa olinmagan bo\'lsa, bitimni bekor qiling');

      return {
        data: {
          weighedAt: new Date(),
          totalAmount: total,
          scalePhotoKey: dto.scalePhotoKey ?? null,
          priceChangePending: priceCut,
          supplierConfirmDue: addHours(new Date(), RULES.deal.autoConfirmHours),
        },
        payload: { items: dto.items, totalAmount: total, priceCut },
      };
    });
  }

  /** Topshiruvchi vazn/narxga rozi emas → qayta tortish. Narx tushirish urinishi yig'uvchi hisobiga yoziladi. */
  async rejectWeighing(userId: string, dealId: string, reason: string) {
    return this.run(userId, dealId, 'REJECT_WEIGHING', async (tx, deal) => {
      if (deal.priceChangePending) await this.trust.onPriceCutRejected(tx, deal.collectorId);
      await tx.dealItem.updateMany({
        where: { dealId: deal.id },
        data: { weightKg: null, finalPricePerKg: null, amount: null },
      });
      return {
        data: { totalAmount: null, priceChangePending: false, supplierConfirmDue: null, weighedAt: null },
        payload: { reason, hadPriceCut: deal.priceChangePending },
      };
    });
  }

  /** "Pulni oldim" — bitim yakuni. Bu bosqichdagi summa = kelajakdagi komissiya asosi. */
  async confirm(userId: string, dealId: string) {
    return this.run(userId, dealId, 'CONFIRM', async (tx, deal) => {
      await this.afterCommitCompletion(tx, deal.id);
      return { data: { completedAt: new Date(), priceChangePending: false } };
    });
  }

  async cancel(userId: string, dealId: string, dto: CancelDto) {
    return this.run(userId, dealId, 'CANCEL', async (tx, deal, actor) => {
      if (actor === 'COLLECTOR') {
        await this.trust.onCollectorCancel(tx, deal.collectorId);
        await this.reopenRequest(tx, deal);
      } else {
        await tx.pickupRequest.update({ where: { id: deal.requestId }, data: { status: 'CANCELLED' } });
      }
      return {
        data: { closedAt: new Date(), cancelReason: dto.reason, cancelledById: userId },
        payload: { reason: dto.reason, by: actor },
      };
    });
  }

  /** Vaqt oralig'idan 30 daqiqa o'tib ham kelmasa — topshiruvchi belgilaydi; so'rov boshqa takliflar uchun qayta ochiladi. */
  async markNoShow(userId: string, dealId: string) {
    return this.run(userId, dealId, 'MARK_NO_SHOW', async (tx, deal) => {
      const req = await tx.pickupRequest.findUniqueOrThrow({ where: { id: deal.requestId } });
      const allowedAt = addMinutes(req.windowEnd, RULES.deal.noShowGraceMin);
      if (new Date() < allowedAt) throw new BadRequestException(`"Kelmadi" ${allowedAt.toISOString()} dan keyin belgilanadi`);
      await this.trust.onNoShow(tx, deal.collectorId);
      await this.reopenRequest(tx, deal);
      return { data: { closedAt: new Date() } };
    });
  }

  // ───────────────────────────── Tizim (cron) ─────────────────────────────

  /**
   * 24 soat ichida tasdiqlanmagan WEIGHED bitimlar: narx o'zgarmagan bo'lsa — avto-tasdiq,
   * narx tushirilgan bo'lsa — avto-nizo (sukut rozilik emas).
   */
  async processConfirmDeadlines(batch = 100): Promise<{ confirmed: number; disputed: number }> {
    const due = await this.prisma.deal.findMany({
      where: { status: 'WEIGHED', supplierConfirmDue: { lte: new Date() } },
      take: batch,
      select: { id: true, priceChangePending: true },
    });
    let confirmed = 0;
    let disputed = 0;
    for (const d of due) {
      try {
        if (d.priceChangePending) {
          await this.run(null, d.id, 'OPEN_DISPUTE', async (tx, deal) => {
            await tx.dispute.create({
              data: {
                dealId: deal.id,
                openedById: null,
                reason: 'PRICE_CHANGED',
                description: 'Narx tushirildi, topshiruvchi 24 soat ichida tasdiqlamadi',
                previousStatus: deal.status,
              },
            });
            return { data: {} };
          });
          disputed++;
        } else {
          await this.run(null, d.id, 'AUTO_CONFIRM', async (tx, deal) => {
            await this.afterCommitCompletion(tx, deal.id);
            return { data: { completedAt: new Date() } };
          });
          confirmed++;
        }
      } catch (e) {
        if (!(e instanceof ConflictException)) throw e; // parallel o'zgargan — keyingi aylanishda
      }
    }
    return { confirmed, disputed };
  }

  // ───────────────────────────── O'qish ─────────────────────────────

  async listForUser(userId: string, status?: DealStatus) {
    const deals = await this.prisma.deal.findMany({
      where: { OR: [{ supplierId: userId }, { collectorId: userId }], ...(status && { status }) },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: { items: true, request: { select: { addressText: true, windowStart: true, windowEnd: true } } },
    });
    return deals.map((d) => ({
      id: d.id,
      status: d.status,
      kind: d.kind,
      role: d.supplierId === userId ? 'SUPPLIER' : 'COLLECTOR',
      totalAmount: d.totalAmount,
      window: { start: d.request.windowStart, end: d.request.windowEnd },
      addressText: d.request.addressText,
      updatedAt: d.updatedAt,
      materials: d.items.map((i) => i.materialId),
    }));
  }

  /** Bitim tafsiloti: qabul qilingach manzil va telefon ochiladi. allowedActions — klient tugmalarini boshqaradi. */
  async getForUser(userId: string, dealId: string, isAdmin = false) {
    const d = await this.prisma.deal.findUnique({
      where: { id: dealId },
      include: {
        items: { include: { material: true } },
        request: { include: { photos: true } },
        supplier: true,
        collector: { include: { collector: true } },
        dispute: true,
        ratings: { where: { raterId: userId }, select: { id: true } },
      },
    });
    if (!d) throw new NotFoundException('Bitim topilmadi');
    const actor = this.actorOf(d, userId, isAdmin);
    return {
      id: d.id,
      status: d.status,
      kind: d.kind,
      role: actor,
      version: d.version,
      allowedActions: actor === 'ADMIN' ? [] : allowedActions(d.status, actor),
      canRate: d.status === 'COMPLETED' && d.ratings.length === 0 && actor !== 'ADMIN',
      request: {
        id: d.request.id,
        lat: d.request.lat,
        lng: d.request.lng,
        addressText: d.request.addressText,
        note: d.request.note,
        windowStart: d.request.windowStart,
        windowEnd: d.request.windowEnd,
        photoKeys: d.request.photos.map((p) => p.fileKey),
      },
      supplier: { id: d.supplier.id, name: d.supplier.name, phone: d.supplier.phone, rating: ratingOf(d.supplier) },
      collector: d.collector.collector
        ? { ...presentCollector(d.collector.collector, d.collector), phone: d.collector.phone }
        : null,
      items: d.items.map((i) => ({
        materialId: i.materialId,
        nameUz: i.material.nameUz,
        estKg: decimalToNumber(i.estKg),
        lockedPricePerKg: i.lockedPricePerKg,
        finalPricePerKg: i.finalPricePerKg,
        weightKg: decimalToNumber(i.weightKg),
        amount: i.amount,
        priceCut: i.finalPricePerKg !== null && i.finalPricePerKg < i.lockedPricePerKg,
      })),
      totalAmount: d.totalAmount,
      scalePhotoKey: d.scalePhotoKey,
      priceChangePending: d.priceChangePending,
      supplierConfirmDue: d.supplierConfirmDue,
      dispute: d.dispute,
      timeline: {
        createdAt: d.createdAt,
        enRouteAt: d.enRouteAt,
        arrivedAt: d.arrivedAt,
        weighedAt: d.weighedAt,
        completedAt: d.completedAt,
        closedAt: d.closedAt,
      },
      cancelReason: d.cancelReason,
    };
  }

  async events(userId: string, dealId: string, isAdmin = false) {
    const d = await this.prisma.deal.findUnique({ where: { id: dealId } });
    if (!d) throw new NotFoundException('Bitim topilmadi');
    this.actorOf(d, userId, isAdmin);
    return this.prisma.dealEvent.findMany({ where: { dealId }, orderBy: { createdAt: 'asc' } });
  }

  // ───────────────────────────── Ichki ─────────────────────────────

  /** isAdmin — faqat o'qish uchun admin kirishi (JWT roli bo'yicha) */
  actorOf(deal: Pick<Deal, 'supplierId' | 'collectorId'>, userId: string, isAdmin = false): DealActor {
    if (deal.supplierId === userId) return 'SUPPLIER';
    if (deal.collectorId === userId) return 'COLLECTOR';
    if (isAdmin) return 'ADMIN';
    throw new ForbiddenException('Siz bu bitim ishtirokchisi emassiz');
  }

  /**
   * Barcha o'tishlar yagona yo'ldan: holat mashinasi tekshiruvi → domen mantiqi → optimistic update
   * (id + version) → audit hodisasi → commitdan keyin real-time xabar.
   * userId=null — tizim (cron), ADMIN o'tishlari esa DisputesService orqali (actorOverride).
   */
  async run(
    userId: string | null,
    dealId: string,
    action: DealAction,
    apply: (tx: Tx, deal: DealWithItems, actor: DealActor) => Promise<{ data: Prisma.DealUpdateManyMutationInput; payload?: unknown }>,
    actorOverride?: DealActor,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const deal = await tx.deal.findUnique({ where: { id: dealId }, include: { items: true } });
      if (!deal) throw new NotFoundException('Bitim topilmadi');
      const actor: DealActor = actorOverride ?? (userId === null ? 'SYSTEM' : this.actorOf(deal, userId));

      let to: DealStatus;
      try {
        to = nextStatus(deal.status, action, actor);
      } catch (e) {
        if (e instanceof InvalidTransitionError)
          throw e.reason === 'ACTOR' ? new ForbiddenException(e.message) : new ConflictException(e.message);
        throw e;
      }

      const { data, payload } = await apply(tx, deal, actor);
      const res = await tx.deal.updateMany({
        where: { id: deal.id, version: deal.version },
        data: { ...data, status: to, version: { increment: 1 } },
      });
      if (res.count === 0) throw new ConflictException('Bitim parallel o\'zgardi, sahifani yangilang');
      await this.logEvent(tx, deal.id, userId, action, deal.status, to, payload);
      return { ...deal, status: to };
    });
    this.notify(updated, updated.status);
    return userId && actorOverride !== 'ADMIN' ? this.getForUser(userId, dealId) : { id: dealId, status: updated.status };
  }

  /** Yakunlanishdagi ishonch ko'rsatkichlari — aynan shu tranzaksiyada */
  private async afterCommitCompletion(tx: Tx, dealId: string) {
    await this.trust.onCompleted(tx, dealId);
  }

  /** Yig'uvchi aybi bilan yopilgan bitim: so'rov boshqa takliflar uchun qayta ochiladi */
  private async reopenRequest(tx: Tx, deal: Deal) {
    const req = await tx.pickupRequest.findUniqueOrThrow({ where: { id: deal.requestId } });
    const stillValid = req.windowEnd > new Date();
    await tx.pickupRequest.update({
      where: { id: req.id },
      data: { status: stillValid ? 'OPEN' : 'EXPIRED', expiresAt: stillValid ? req.windowEnd : req.expiresAt },
    });
    if (deal.offerId) await tx.offer.update({ where: { id: deal.offerId }, data: { status: 'WITHDRAWN' } });
    if (stillValid) {
      // Avval rad etilgan takliflar qayta kutish holatiga — topshiruvchi darhol boshqasini tanlay oladi
      await tx.offer.updateMany({
        where: { requestId: req.id, status: 'REJECTED', id: { not: deal.offerId ?? undefined } },
        data: { status: 'PENDING' },
      });
    }
  }

  async logEvent(tx: Tx, dealId: string, actorId: string | null, type: string, from: DealStatus | null, to: DealStatus | null, payload?: unknown) {
    await tx.dealEvent.create({
      data: {
        dealId,
        actorId,
        type,
        fromStatus: from,
        toStatus: to,
        payload: payload === undefined ? undefined : (payload as Prisma.InputJsonValue),
      },
    });
  }

  private notify(deal: Pick<Deal, 'id' | 'supplierId' | 'collectorId'>, status: DealStatus) {
    this.realtime.emit([deal.supplierId, deal.collectorId], 'deal.updated', { dealId: deal.id, status });
  }
}
