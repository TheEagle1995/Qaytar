import { Injectable, Logger } from '@nestjs/common';
import { RULES } from '../config/business-rules';
import { Tx } from '../prisma/prisma.service';

/**
 * Ishonch ko'rsatkichlarini yangilash. Har doim chaqiruvchining tranzaksiyasi ichida —
 * bitim holati va hisoblagichlar hech qachon ajralib qolmaydi.
 */
@Injectable()
export class TrustService {
  private readonly log = new Logger(TrustService.name);

  async onCompleted(tx: Tx, dealId: string): Promise<void> {
    const deal = await tx.deal.findUniqueOrThrow({ where: { id: dealId }, include: { items: true } });
    const est = deal.items.reduce((s, i) => s + i.estKg.toNumber(), 0);
    const actual = deal.items.reduce((s, i) => s + (i.weightKg?.toNumber() ?? 0), 0);
    const ratio = est > 0 && actual > 0 ? Math.min(actual / est, 3) : null; // 3× dan yuqori — taxmin xatosi, kesamiz
    await tx.collectorProfile.update({
      where: { userId: deal.collectorId },
      data: {
        completedDeals: { increment: 1 },
        ...(ratio !== null && { weightRatioSum: { increment: ratio }, weightRatioCount: { increment: 1 } }),
      },
    });
  }

  async onCompletionReverted(tx: Tx, collectorId: string): Promise<void> {
    await tx.collectorProfile.update({ where: { userId: collectorId }, data: { completedDeals: { decrement: 1 } } });
  }

  async onNoShow(tx: Tx, collectorId: string): Promise<void> {
    const p = await tx.collectorProfile.update({ where: { userId: collectorId }, data: { noShowCount: { increment: 1 } } });
    if (p.noShowCount >= RULES.trust.autoSuspendNoShows) await this.suspend(tx, collectorId, 'NO_SHOW_LIMIT');
  }

  async onCollectorCancel(tx: Tx, collectorId: string): Promise<void> {
    await tx.collectorProfile.update({ where: { userId: collectorId }, data: { cancelCount: { increment: 1 } } });
  }

  async onPriceCutRejected(tx: Tx, collectorId: string): Promise<void> {
    await tx.collectorProfile.update({ where: { userId: collectorId }, data: { priceCutCount: { increment: 1 } } });
  }

  async onDisputeLost(tx: Tx, collectorId: string): Promise<void> {
    const p = await tx.collectorProfile.update({ where: { userId: collectorId }, data: { disputesLost: { increment: 1 } } });
    if (p.disputesLost >= RULES.trust.autoSuspendDisputesLost) await this.suspend(tx, collectorId, 'DISPUTE_LIMIT');
  }

  /** Avto-to'xtatish: yangi takliflar va lentani yopadi; faol bitimlar davom etadi. Admin qayta ochadi. */
  private async suspend(tx: Tx, userId: string, reason: string): Promise<void> {
    await tx.user.update({ where: { id: userId }, data: { status: 'SUSPENDED' } });
    await tx.collectorProfile.update({ where: { userId }, data: { isAvailable: false, verificationNote: `AUTO_SUSPENDED:${reason}` } });
    this.log.warn(`Collector ${userId} auto-suspended: ${reason}`);
  }
}
