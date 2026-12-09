import { BadRequestException, Body, Controller, Get, HttpCode, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiQuery, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { AuthService } from '../auth/auth.service';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { DealInteractionsService } from '../deals/interactions.service';
import { DealsModule } from '../deals/deals.module';
import { DisputeResolution, DisputeStatus, VerificationStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { RULES } from '../config/business-rules';

class VerificationDecisionDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] }) @IsIn(['APPROVE', 'REJECT']) decision: 'APPROVE' | 'REJECT';
  @ApiProperty({ required: false }) @IsOptional() @IsString() @Length(0, 300) note?: string;
}

class SeedPriceDto {
  @ApiProperty() @IsInt() @Min(0) @Max(RULES.pricing.maxPricePerKg) minPerKg: number;
  @ApiProperty() @IsInt() @Min(0) @Max(RULES.pricing.maxPricePerKg) medianPerKg: number;
  @ApiProperty() @IsInt() @Min(0) @Max(RULES.pricing.maxPricePerKg) maxPerKg: number;
  @ApiProperty({ example: '12 ta qabul punkti, 2026-12 qo\'ng\'iroqlar' }) @IsString() @Length(3, 200) source: string;
}

class ResolveDisputeDto {
  @ApiProperty({ enum: DisputeResolution }) @IsEnum(DisputeResolution) resolution: DisputeResolution;
  @ApiProperty({ enum: ['COMPLETED', 'CANCELLED'] }) @IsIn(['COMPLETED', 'CANCELLED']) outcome: 'COMPLETED' | 'CANCELLED';
  @ApiProperty() @IsString() @Length(3, 1000) note: string;
}

class SuspendDto {
  @ApiProperty() @IsString() @Length(3, 300) reason: string;
}

class StatsQuery {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

/**
 * Masofadan boshqaruv paneli API'si (joyda jamoa yo'q): verifikatsiya navbati, sovuq start narxlari,
 * nizolar, foydalanuvchini to'xtatish va GMV statistikasi (kelajakdagi komissiya uchun o'lchov).
 */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin')
class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ix: DealInteractionsService,
    private readonly auth: AuthService,
  ) {}

  @Get('verifications')
  @ApiQuery({ name: 'status', enum: VerificationStatus, required: false })
  verifications(@Query('status') status: VerificationStatus = 'PENDING') {
    return this.prisma.collectorProfile.findMany({
      where: { verificationStatus: status },
      include: { documents: true, user: { select: { phone: true, name: true, createdAt: true } } },
      orderBy: { updatedAt: 'asc' },
      take: 100,
    });
  }

  @Post('verifications/:collectorId')
  @HttpCode(200)
  async decide(@Param('collectorId', ParseUUIDPipe) id: string, @Body() dto: VerificationDecisionDto) {
    const r = await this.prisma.collectorProfile.updateMany({
      where: { userId: id, verificationStatus: 'PENDING' },
      data:
        dto.decision === 'APPROVE'
          ? { verificationStatus: 'VERIFIED', verifiedAt: new Date(), verificationNote: dto.note ?? null }
          : { verificationStatus: 'REJECTED', verificationNote: dto.note ?? 'Hujjatlar yaroqsiz' },
    });
    if (!r.count) throw new BadRequestException('Kutilayotgan ariza topilmadi');
    return this.prisma.collectorProfile.findUnique({ where: { userId: id } });
  }

  @Put('seed-prices/:materialId')
  async seedPrice(@CurrentUser() u: AuthUser, @Param('materialId') materialId: string, @Body() dto: SeedPriceDto) {
    if (!(dto.minPerKg <= dto.medianPerKg && dto.medianPerKg <= dto.maxPerKg)) throw new BadRequestException('min ≤ median ≤ max');
    if (!(await this.prisma.material.findUnique({ where: { id: materialId } }))) throw new NotFoundException('Material topilmadi');
    return this.prisma.seedPrice.upsert({
      where: { materialId },
      create: { materialId, ...dto, updatedById: u.id },
      update: { ...dto, updatedById: u.id },
    });
  }

  @Get('disputes')
  @ApiQuery({ name: 'status', enum: DisputeStatus, required: false })
  disputes(@Query('status') status: DisputeStatus = 'OPEN') {
    return this.prisma.dispute.findMany({
      where: { status },
      orderBy: { createdAt: 'asc' },
      take: 100,
      include: {
        deal: {
          include: {
            items: true,
            events: { orderBy: { createdAt: 'asc' } },
            messages: { orderBy: { createdAt: 'asc' }, take: 200 },
            supplier: { select: { id: true, phone: true, name: true } },
            collector: { select: { id: true, phone: true, name: true } },
          },
        },
      },
    });
  }

  @Post('disputes/:id/resolve')
  @HttpCode(200)
  resolve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolveDisputeDto) {
    return this.ix.resolveDispute(u.id, id, dto.resolution, dto.outcome, dto.note);
  }

  @Post('users/:id/suspend')
  @HttpCode(200)
  async suspend(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SuspendDto) {
    const user = await this.prisma.user.update({ where: { id }, data: { status: 'SUSPENDED' } });
    await this.prisma.collectorProfile.updateMany({ where: { userId: id }, data: { isAvailable: false, verificationNote: `SUSPENDED:${dto.reason}` } });
    await this.auth.revokeAll(id);
    return user;
  }

  @Post('users/:id/unsuspend')
  @HttpCode(200)
  async unsuspend(@Param('id', ParseUUIDPipe) id: string) {
    // Avto-to'xtatish hisoblagichlari nolga tushiriladi — aks holda keyingi hodisada darhol qayta to'xtaydi
    await this.prisma.collectorProfile.updateMany({ where: { userId: id }, data: { noShowCount: 0, disputesLost: 0, verificationNote: null } });
    return this.prisma.user.update({ where: { id }, data: { status: 'ACTIVE' } });
  }

  /** GMV va hajm: komissiya ulanganda daromad prognozi shu raqamlardan */
  @Get('stats')
  async stats(@Query() q: StatsQuery) {
    const from = q.from ? new Date(q.from) : new Date(Date.now() - 30 * 86_400_000);
    const to = q.to ? new Date(q.to) : new Date();
    const [byStatus, gmv, byMaterial, users] = await Promise.all([
      this.prisma.deal.groupBy({ by: ['status'], where: { createdAt: { gte: from, lt: to } }, _count: true }),
      this.prisma.deal.aggregate({
        where: { status: 'COMPLETED', completedAt: { gte: from, lt: to } },
        _sum: { totalAmount: true },
        _count: true,
      }),
      this.prisma.$queryRaw<{ materialId: string; kg: number; amount: number }[]>`
        SELECT di."materialId", COALESCE(SUM(di."weightKg"), 0)::float8 AS kg, COALESCE(SUM(di.amount), 0)::float8 AS amount
        FROM deal_items di JOIN deals d ON d.id = di."dealId"
        WHERE d.status = 'COMPLETED' AND d."completedAt" >= ${from} AND d."completedAt" < ${to}
        GROUP BY di."materialId" ORDER BY kg DESC`,
      this.prisma.user.groupBy({ by: ['role'], _count: true }),
    ]);
    return {
      period: { from, to },
      dealsByStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
      completed: { count: gmv._count, gmv: gmv._sum.totalAmount ?? 0 },
      byMaterial,
      usersByRole: Object.fromEntries(users.map((u) => [u.role, u._count])),
    };
  }
}

@Module({ imports: [DealsModule], controllers: [AdminController] })
export class AdminModule {}
