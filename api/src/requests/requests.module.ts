import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { CreateRequestDto, FeedQueryDto, WindowDto } from './requests.dto';
import { RequestsService } from './requests.service';

@ApiTags('requests')
@ApiBearerAuth()
@Controller('requests')
class RequestsController {
  constructor(private readonly svc: RequestsService) {}

  @Post()
  @Roles('SUPPLIER')
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateRequestDto) {
    return this.svc.create(u.id, dto);
  }

  @Get('mine')
  @Roles('SUPPLIER')
  mine(@CurrentUser() u: AuthUser) {
    return this.svc.listMine(u.id);
  }

  /** Yig'uvchi lentasi */
  @Get('feed')
  @Roles('COLLECTOR')
  feed(@CurrentUser() u: AuthUser, @Query() q: FeedQueryDto) {
    return this.svc.feed(u.id, q);
  }

  @Get(':id')
  @Roles('SUPPLIER')
  get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.getForSupplier(u.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Roles('SUPPLIER')
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.cancel(u.id, id);
  }

  @Post(':id/repost')
  @Roles('SUPPLIER')
  repost(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: WindowDto) {
    return this.svc.repost(u.id, id, dto);
  }
}

@Module({ controllers: [RequestsController], providers: [RequestsService], exports: [RequestsService] })
export class RequestsModule {}
