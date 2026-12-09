import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import Redis from 'ioredis';
import { REDIS } from '../redis/redis.module';

const CODE_TTL_SEC = 300;
const RESEND_COOLDOWN_SEC = 60;
const MAX_ATTEMPTS = 5;
const DAILY_LIMIT = 10;

const hash = (code: string, phone: string) => createHash('sha256').update(`${phone}:${code}`).digest();

/**
 * OTP: Redis'da faqat hash saqlanadi. Raqam bo'yicha: 60 s qayta yuborish oralig'i,
 * kuniga 10 ta SMS, kod uchun 5 ta urinish — SMS pulini va brute-force'ni cheklaydi.
 */
@Injectable()
export class OtpService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async issue(phone: string): Promise<string> {
    const cooldownKey = `otp:cd:${phone}`;
    const dailyKey = `otp:day:${phone}`;

    const ok = await this.redis.set(cooldownKey, '1', 'EX', RESEND_COOLDOWN_SEC, 'NX');
    if (!ok) throw new HttpException('Kodni qayta so\'rashdan oldin 1 daqiqa kuting', HttpStatus.TOO_MANY_REQUESTS);

    const count = await this.redis.incr(dailyKey);
    if (count === 1) await this.redis.expire(dailyKey, 86_400);
    if (count > DAILY_LIMIT) throw new HttpException('Bugungi SMS limiti tugadi', HttpStatus.TOO_MANY_REQUESTS);

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.redis
      .multi()
      .set(`otp:code:${phone}`, hash(code, phone).toString('hex'), 'EX', CODE_TTL_SEC)
      .del(`otp:att:${phone}`)
      .exec();
    return code;
  }

  async verify(phone: string, code: string): Promise<boolean> {
    const stored = await this.redis.get(`otp:code:${phone}`);
    if (!stored) return false;

    const attempts = await this.redis.incr(`otp:att:${phone}`);
    if (attempts === 1) await this.redis.expire(`otp:att:${phone}`, CODE_TTL_SEC);
    if (attempts > MAX_ATTEMPTS) {
      await this.redis.del(`otp:code:${phone}`);
      throw new HttpException('Urinishlar tugadi, yangi kod so\'rang', HttpStatus.TOO_MANY_REQUESTS);
    }

    const match = timingSafeEqual(Buffer.from(stored, 'hex'), hash(code, phone));
    if (match) await this.redis.del(`otp:code:${phone}`, `otp:att:${phone}`);
    return match;
  }
}
