import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import { AppConfig } from '../config/app-config.service';
import { PrismaService } from '../prisma/prisma.service';
import { AccessPayload } from '../common/guards';
import { OtpService } from './otp.service';
import { SmsProvider } from './sms/sms.provider';
import { User } from '../generated/prisma/client';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly sms: SmsProvider,
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
  ) {}

  async requestOtp(phone: string): Promise<{ sent: true; devCode?: string }> {
    const code = await this.otp.issue(phone);
    await this.sms.send(phone, `Qaytar: tasdiqlash kodi ${code}. Hech kimga aytmang.`);
    return this.config.get('OTP_DEV_ECHO') ? { sent: true, devCode: code } : { sent: true };
  }

  async verifyOtp(phone: string, code: string): Promise<TokenPair & { user: User; isNew: boolean }> {
    if (!(await this.otp.verify(phone, code))) throw new UnauthorizedException('Kod noto\'g\'ri yoki muddati o\'tgan');

    const isAdmin = this.config.get('ADMIN_PHONES').includes(phone);
    const existing = await this.prisma.user.findUnique({ where: { phone } });
    if (existing?.status === 'SUSPENDED') throw new ForbiddenException('Hisobingiz to\'xtatilgan');

    const user =
      existing ??
      (await this.prisma.user.create({ data: { phone, role: isAdmin ? 'ADMIN' : 'SUPPLIER' } }));
    if (existing && isAdmin && existing.role !== 'ADMIN') {
      await this.prisma.user.update({ where: { id: existing.id }, data: { role: 'ADMIN' } });
      user.role = 'ADMIN';
    }

    return { ...(await this.issueTokens(user)), user, isNew: !existing };
  }

  /** Refresh token rotatsiyasi: eski token bekor qilinadi. Bekor qilingan token qayta ishlatilsa — barcha sessiyalar yopiladi. */
  async refresh(refreshToken: string): Promise<TokenPair> {
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { user: true },
    });
    if (!record || record.expiresAt < new Date()) throw new UnauthorizedException('Refresh token yaroqsiz');
    if (record.revokedAt) {
      await this.revokeAll(record.userId);
      throw new UnauthorizedException('Token qayta ishlatildi, barcha sessiyalar yopildi');
    }
    if (record.user.status === 'SUSPENDED') throw new ForbiddenException('Hisobingiz to\'xtatilgan');

    const revoked = await this.prisma.refreshToken.updateMany({
      where: { id: record.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count === 0) throw new UnauthorizedException('Refresh token yaroqsiz');
    return this.issueTokens(record.user);
  }

  async logout(refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAll(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async issueTokens(user: Pick<User, 'id' | 'role'>): Promise<TokenPair> {
    const ttl = this.config.get('JWT_ACCESS_TTL_SEC');
    const payload: AccessPayload = { sub: user.id, role: user.role };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.get('JWT_ACCESS_SECRET'),
      expiresIn: ttl,
    });
    const refreshToken = randomBytes(48).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + this.config.get('JWT_REFRESH_TTL_DAYS') * 86_400_000),
      },
    });
    return { accessToken, refreshToken, expiresIn: ttl };
  }
}
