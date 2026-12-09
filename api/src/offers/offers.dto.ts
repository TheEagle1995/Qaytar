import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsDateString, IsInt, IsOptional, IsString, Length, Max, Min, ValidateNested } from 'class-validator';
import { RULES } from '../config/business-rules';

export class OfferPriceDto {
  @ApiProperty() @IsString() materialId: string;
  @ApiProperty() @IsInt() @Min(0) @Max(RULES.pricing.maxPricePerKg) pricePerKg: number;
}

export class CreateOfferDto {
  @ApiProperty({ description: 'Taxminiy kelish vaqti' }) @IsDateString() etaAt: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 300) message?: string;

  @ApiPropertyOptional({ type: [OfferPriceDto], description: 'Berilmasa — profildagi narx ro\'yxati' })
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => OfferPriceDto)
  @ArrayMaxSize(9)
  prices?: OfferPriceDto[];
}
