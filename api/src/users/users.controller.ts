import { BadRequestException, Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsIn, IsString, Length } from 'class-validator';
import { AuthService } from '../auth/auth.service';
import { AuthUser, CurrentUser } from '../common/auth.decorators';
import { ratingOf } from '../common/presenters';
import { PrismaService } from '../prisma/prisma.service';
import { ACTIVE_DEAL_STATUSES } from '../deals/deal-state-machine';

class UpdateMeDto {
  @ApiProperty() @IsString() @Length(2, 80) name: string;
}

class ChangeRoleDto {
  @ApiProperty({ enum: ['SUPPLIER', 'COLLECTOR'] }) @IsIn(['SUPPLIER', 'COLLECTOR']) role: 'SUPPLIER' | 'COLLECTOR';
}

@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  @Get()
  async me(@CurrentUser() u: AuthUser) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id }, include: { collector: true } });
    const { ratingSum, ratingCount, ...rest } = user;
    return { ...rest, rating: ratingOf({ ratingSum, ratingCount }) };
  }

  @Patch()
  update(@CurrentUser() u: AuthUser, @Body() dto: UpdateMeDto) {
    return this.prisma.user.update({ where: { id: u.id }, data: { name: dto.name.trim() } });
  }

  /** Rol JWT ichida — almashtirilgach yangi tokenlar qaytariladi. Faol bitim bo'lsa taqiqlanadi. */
  @Post('role')
  async changeRole(@CurrentUser() u: AuthUser, @Body() dto: ChangeRoleDto) {
    if (u.role === 'ADMIN') throw new BadRequestException('Admin rolini bu yerda o\'zgartirib bo\'lmaydi');
    const active = await this.prisma.deal.count({
      where: { OR: [{ supplierId: u.id }, { collectorId: u.id }], status: { in: ACTIVE_DEAL_STATUSES } },
    });
    if (active > 0) throw new BadRequestException('Faol bitimlar tugaguncha rolni o\'zgartirib bo\'lmaydi');
    const user = await this.prisma.user.update({ where: { id: u.id }, data: { role: dto.role } });
    await this.auth.revokeAll(u.id);
    return { user, ...(await this.auth.issueTokens(user)) };
  }
}
