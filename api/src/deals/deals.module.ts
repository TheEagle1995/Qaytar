import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { DealStatus } from '../generated/prisma/enums';
import { OffersService } from '../offers/offers.service';
import { CreateOfferDto } from '../offers/offers.dto';
import { ArriveDto, CancelDto, MessageDto, OpenDisputeDto, RateDto, ReasonDto, WeighDto } from './deals.dto';
import { DealsService } from './deals.service';
import { DealInteractionsService } from './interactions.service';
import { TrustService } from './trust.service';

@ApiTags('offers')
@ApiBearerAuth()
@Controller()
class OffersController {
  constructor(
    private readonly offers: OffersService,
    private readonly deals: DealsService,
  ) {}

  @Post('requests/:id/offers')
  @Roles('COLLECTOR')
  create(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateOfferDto) {
    return this.offers.create(u.id, id, dto);
  }

  @Get('requests/:id/offers')
  @Roles('SUPPLIER')
  list(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.offers.listForRequest(u.id, id);
  }

  @Get('offers/mine')
  @Roles('COLLECTOR')
  mine(@CurrentUser() u: AuthUser) {
    return this.offers.listMine(u.id);
  }

  @Post('offers/:id/withdraw')
  @HttpCode(200)
  @Roles('COLLECTOR')
  withdraw(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.offers.withdraw(u.id, id);
  }

  /** Qabul qilish → bitim yaratiladi, narx qulflanadi */
  @Post('offers/:id/accept')
  @HttpCode(200)
  @Roles('SUPPLIER')
  accept(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.deals.acceptOffer(u.id, id);
  }
}

@ApiTags('deals')
@ApiBearerAuth()
@Controller('deals')
class DealsController {
  constructor(
    private readonly deals: DealsService,
    private readonly ix: DealInteractionsService,
  ) {}

  @Get()
  @ApiQuery({ name: 'status', enum: DealStatus, required: false })
  list(@CurrentUser() u: AuthUser, @Query('status') status?: DealStatus) {
    return this.deals.listForUser(u.id, status && Object.values(DealStatus).includes(status) ? status : undefined);
  }

  @Get(':id')
  get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.deals.getForUser(u.id, id, u.role === 'ADMIN');
  }

  @Get(':id/events')
  events(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.deals.events(u.id, id, u.role === 'ADMIN');
  }

  @Post(':id/en-route') @HttpCode(200)
  enRoute(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.deals.startRoute(u.id, id);
  }

  @Post(':id/arrive') @HttpCode(200)
  arrive(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ArriveDto) {
    return this.deals.arrive(u.id, id, dto);
  }

  @Post(':id/weigh') @HttpCode(200)
  weigh(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: WeighDto) {
    return this.deals.weigh(u.id, id, dto);
  }

  @Post(':id/reject-weighing') @HttpCode(200)
  rejectWeighing(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) {
    return this.deals.rejectWeighing(u.id, id, dto.reason);
  }

  /** Topshiruvchi: "Pulni oldim" */
  @Post(':id/confirm') @HttpCode(200)
  confirm(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.deals.confirm(u.id, id);
  }

  @Post(':id/cancel') @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDto) {
    return this.deals.cancel(u.id, id, dto);
  }

  @Post(':id/no-show') @HttpCode(200)
  noShow(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.deals.markNoShow(u.id, id);
  }

  @Post(':id/dispute') @HttpCode(200)
  dispute(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: OpenDisputeDto) {
    return this.ix.openDispute(u.id, id, dto);
  }

  @Post(':id/rating')
  rate(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RateDto) {
    return this.ix.rate(u.id, id, dto);
  }

  @Get(':id/messages')
  @ApiQuery({ name: 'before', required: false })
  messages(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('before') before?: string) {
    return this.ix.messages(u.id, id, before, u.role === 'ADMIN');
  }

  @Post(':id/messages')
  send(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MessageDto) {
    return this.ix.sendMessage(u.id, id, dto);
  }
}

@Module({
  controllers: [OffersController, DealsController],
  providers: [DealsService, DealInteractionsService, TrustService, OffersService],
  exports: [DealsService, DealInteractionsService, TrustService],
})
export class DealsModule {}
