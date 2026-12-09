import { Controller, Get, Global, Module, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsLatitude, IsLongitude } from 'class-validator';
import { PricingService } from './pricing.service';

class PointQuery {
  @Type(() => Number) @IsLatitude() lat: number;
  @Type(() => Number) @IsLongitude() lng: number;
}

@ApiTags('prices')
@ApiBearerAuth()
@Controller('prices')
class PricingController {
  constructor(private readonly pricing: PricingService) {}

  /** "Karton: hududingizda ~X–Y so'm/kg" — so'rov yaratish ekrani uchun */
  @Get('reference')
  async reference(@Query() q: PointQuery) {
    return [...(await this.pricing.referenceAt(q.lat, q.lng)).values()];
  }
}

@Global()
@Module({ controllers: [PricingController], providers: [PricingService], exports: [PricingService] })
export class PricingModule {}
