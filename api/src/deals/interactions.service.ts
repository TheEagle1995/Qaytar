import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { RULES } from '../config/business-rules';
import { addHours } from '../common/time';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime';
import { ACTIVE_DEAL_STATUSES } from './deal-state-machine';
import { COLLECTOR_TAGS, MessageDto, OpenDisputeDto, RateDto, SUPPLIER_TAGS } from './deals.dto';
import { DealsService } from './deals.service';
import { TrustService } from './trust.service';
import { DisputeResolution } from '../generated/prisma/enums';

/** Bitim atrofidagi o'zaro ta'sirlar: baholash, nizo, chat. */
@Injectable()
export class DealInteractionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly deals: DealsService,
    private readonly trust: TrustService,
    private readonly realtime: RealtimeService,
  ) {}

  async rate(userId: string, dealId: string, dto: RateDto) {
    const deal = await this.prisma.deal.findUnique({ where: { id: dealId } });
    if (!deal) throw new NotFoundException('Bitim topilmadi');
    const actor = this.deals.actorOf(deal, userId);
    if (deal.status !== 'COMPLETED') throw new BadRequestException('Faqat yakunlangan bitim baholanadi');

    const allowed: readonly string[] = actor === 'SUPPLIER' ? SUPPLIER_TAGS : COLLECTOR_TAGS;
    const tags = [...new Set(dto.tags ?? [])];
    if (tags.some((t) => !allowed.includes(t))) throw new BadRequestException('Teg bu tomon uchun emas');

    const rateeId = actor === 'SUPPLIER' ? deal.collectorId : deal.supplierId;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const r = await tx.rating.create({
          data: { dealId, raterId: userId, rateeId, stars: dto.stars, tags, comment: dto.comment?.trim() || null },
        });
        await tx.user.update({
          where: { id: rateeId },
          data: { ratingSum: { increment: dto.stars }, ratingCount: { increment: 1 } },
        });
        return r;
      });
    } catch (e: unknown) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('Siz bu bitimni allaqachon baholagansiz');
      throw e;
    }
  }

  async openDispute(userId: string, dealId: string, dto: OpenDisputeDto) {
    return this.deals.run(userId, dealId, 'OPEN_DISPUTE', async (tx, deal) => {
      if (deal.status === 'COMPLETED' && deal.completedAt && addHours(deal.completedAt, RULES.deal.disputeWindowHours) < new Date())
        throw new BadRequestException(`Nizo yakunlangandan keyin ${RULES.deal.disputeWindowHours} soat ichida ochiladi`);
      await tx.dispute.create({
        data: { dealId, openedById: userId, reason: dto.reason, description: dto.description, previousStatus: deal.status },
      });
      return { data: {}, payload: { reason: dto.reason } };
    });
  }

  /**
   * Admin hal qiladi: natija — bitim yakunlanadi yoki bekor bo'ladi.
   * FAVOR_SUPPLIER yig'uvchining yutqazilgan nizolari hisobiga yoziladi (3 ta → avto-to'xtatish).
   */
  async resolveDispute(adminId: string, disputeId: string, resolution: DisputeResolution, outcome: 'COMPLETED' | 'CANCELLED', note: string) {
    const dispute = await this.prisma.dispute.findUnique({ where: { id: disputeId } });
    if (!dispute) throw new NotFoundException('Nizo topilmadi');
    if (dispute.status !== 'OPEN') throw new ConflictException('Nizo allaqachon hal qilingan');

    return this.deals.run(
      adminId,
      dispute.dealId,
      outcome === 'COMPLETED' ? 'RESOLVE_COMPLETE' : 'RESOLVE_CANCEL',
      async (tx, deal) => {
        const claimed = await tx.dispute.updateMany({
          where: { id: disputeId, status: 'OPEN' },
          data: { status: 'RESOLVED', resolution, resolutionNote: note, resolvedById: adminId, resolvedAt: new Date() },
        });
        if (!claimed.count) throw new ConflictException('Nizo allaqachon hal qilingan');

        if (resolution === 'FAVOR_SUPPLIER') await this.trust.onDisputeLost(tx, deal.collectorId);

        const wasCompleted = dispute.previousStatus === 'COMPLETED';
        if (outcome === 'COMPLETED' && !wasCompleted) await this.trust.onCompleted(tx, deal.id);
        if (outcome === 'CANCELLED' && wasCompleted) await this.trust.onCompletionReverted(tx, deal.collectorId);

        return {
          data: outcome === 'COMPLETED'
            ? { completedAt: deal.completedAt ?? new Date(), priceChangePending: false }
            : { closedAt: new Date(), cancelReason: `DISPUTE:${resolution}`, cancelledById: adminId },
          payload: { disputeId, resolution, outcome, note },
        };
      },
      'ADMIN',
    );
  }

  async messages(userId: string, dealId: string, before?: string, isAdmin = false) {
    const deal = await this.prisma.deal.findUnique({ where: { id: dealId } });
    if (!deal) throw new NotFoundException('Bitim topilmadi');
    this.deals.actorOf(deal, userId, isAdmin);
    return this.prisma.message.findMany({
      where: { dealId, ...(before && { createdAt: { lt: new Date(before) } }) },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /** Chat faqat faol bitimda va yakunlangandan keyin nizo muddati ichida */
  async sendMessage(userId: string, dealId: string, dto: MessageDto) {
    const deal = await this.prisma.deal.findUnique({ where: { id: dealId } });
    if (!deal) throw new NotFoundException('Bitim topilmadi');
    this.deals.actorOf(deal, userId);
    const recentlyCompleted =
      deal.status === 'COMPLETED' && deal.completedAt && addHours(deal.completedAt, RULES.deal.disputeWindowHours) > new Date();
    if (!ACTIVE_DEAL_STATUSES.includes(deal.status) && !recentlyCompleted)
      throw new BadRequestException('Bu bitimda chat yopilgan');
    const msg = await this.prisma.message.create({ data: { dealId, senderId: userId, body: dto.body.trim() } });
    this.realtime.emit([deal.supplierId, deal.collectorId], 'message.created', msg);
    return msg;
  }
}
