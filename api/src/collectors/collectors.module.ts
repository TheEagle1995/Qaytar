import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { CreateCollectorProfileDto, SetPricesDto, SubmitVerificationDto, UpdateCollectorProfileDto } from './collectors.dto';
import { CollectorsService } from './collectors.service';

@ApiTags('collector')
@ApiBearerAuth()
@Controller('collector')
@Roles('COLLECTOR')
class CollectorSelfController {
  constructor(private readonly svc: CollectorsService) {}

  @Get('profile')
  get(@CurrentUser() u: AuthUser) {
    return this.svc.getOwn(u.id);
  }

  @Post('profile')
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateCollectorProfileDto) {
    return this.svc.create(u.id, dto);
  }

  @Patch('profile')
  update(@CurrentUser() u: AuthUser, @Body() dto: UpdateCollectorProfileDto) {
    return this.svc.update(u.id, dto);
  }

  @Put('prices')
  setPrices(@CurrentUser() u: AuthUser, @Body() dto: SetPricesDto) {
    return this.svc.setPrices(u.id, dto);
  }

  @Post('verification')
  submit(@CurrentUser() u: AuthUser, @Body() dto: SubmitVerificationDto) {
    return this.svc.submitVerification(u.id, dto);
  }
}

@ApiTags('collectors')
@ApiBearerAuth()
@Controller('collectors')
class CollectorsPublicController {
  constructor(private readonly svc: CollectorsService) {}

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.publicProfile(id);
  }
}

@Module({
  controllers: [CollectorSelfController, CollectorsPublicController],
  providers: [CollectorsService],
  exports: [CollectorsService],
})
export class CollectorsModule {}
