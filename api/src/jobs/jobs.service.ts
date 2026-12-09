import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { DealsService } from '../deals/deals.service';
import { PrismaService } from '../prisma/prisma.service';
import { RecurringService } from '../recurring/recurring.service';
import { REDIS } from '../redis/redis.module';

/**
 * Fon vazifalari. Bir nechta API instansiyasi ishlaganda bitta vazifa faqat bir joyda bajarilishi uchun
 * Redis lock (SET NX PX + egasi tekshirilgan Lua release).
 */
@Injectable()
export class JobsService {
  private readonly log = new Logger(JobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly deals: DealsService,
    private readonly recurring: RecurringService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async minutely(): Promise<void> {
    await this.withLock('job:minutely', 55_000, async () => {
      const expired = await this.expireRequests();
      const deadlines = await this.deals.processConfirmDeadlines();
      if (expired || deadlines.confirmed || deadlines.disputed)
        this.log.log(`expired=${expired} autoConfirmed=${deadlines.confirmed} autoDisputed=${deadlines.disputed}`);
    });
  }

  @Cron('0 */15 * * * *')
  async recurringPickups(): Promise<void> {
    await this.withLock('job:recurring', 10 * 60_000, async () => {
      const n = await this.recurring.generateForTomorrow();
      if (n) this.log.log(`recurring generated=${n}`);
    });
  }

  async expireRequests(): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        UPDATE pickup_requests SET status = 'EXPIRED', "updatedAt" = now()
        WHERE status = 'OPEN' AND "expiresAt" < now()
        RETURNING id`;
      if (rows.length) {
        await tx.offer.updateMany({
          where: { requestId: { in: rows.map((r) => r.id) }, status: 'PENDING' },
          data: { status: 'EXPIRED' },
        });
      }
      return rows.length;
    });
  }

  private async withLock(key: string, ttlMs: number, fn: () => Promise<void>): Promise<void> {
    const token = randomUUID();
    const ok = await this.redis.set(key, token, 'PX', ttlMs, 'NX');
    if (!ok) return;
    try {
      await fn();
    } catch (e) {
      this.log.error(`${key} failed: ${(e as Error).stack}`);
    } finally {
      await this.redis.eval(
        "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
        1,
        key,
        token,
      );
    }
  }
}
