import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsIn, IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString,
  Length, Max, Min, ValidateNested,
} from 'class-validator';
import { RULES } from '../config/business-rules';
import { DisputeReason } from '../generated/prisma/enums';

export class ArriveDto {
  @ApiProperty() @IsLatitude() lat: number;
  @ApiProperty() @IsLongitude() lng: number;
}

export class WeighItemDto {
  @ApiProperty() @IsString() materialId: string;
  @ApiProperty({ description: 'kg, 0 = olinmadi' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(RULES.deal.maxWeightKgPerItem)
  weightKg: number;
  @ApiPropertyOptional({ description: 'Berilmasa qulflangan narx. Pastroq bo\'lsa topshiruvchi tasdiqlashi kerak' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(RULES.pricing.maxPricePerKg)
  pricePerKg?: number;
}

export class WeighDto {
  @ApiProperty({ type: [WeighItemDto] })
  @ValidateNested({ each: true })
  @Type(() => WeighItemDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(9)
  items: WeighItemDto[];

  @ApiPropertyOptional({ description: 'SCALE_PHOTO fayl kaliti, SALE uchun majburiy' })
  @IsOptional()
  @IsString()
  scalePhotoKey?: string;
}

export class ReasonDto {
  @ApiProperty() @IsString() @Length(3, 300) reason: string;
}

export class CancelDto extends ReasonDto {}

export class OpenDisputeDto {
  @ApiProperty({ enum: DisputeReason }) @IsEnum(DisputeReason) reason: DisputeReason;
  @ApiProperty() @IsString() @Length(10, 1000) description: string;
}

export const SUPPLIER_TAGS = ['ON_TIME', 'FAIR_WEIGHT', 'POLITE', 'LATE', 'WEIGHT_DOUBT', 'PRICE_DROPPED', 'RUDE'] as const;
export const COLLECTOR_TAGS = ['ACCURATE_DESCRIPTION', 'READY_ON_TIME', 'POLITE', 'NOT_AS_DESCRIBED', 'MADE_WAIT', 'RUDE'] as const;

export class RateDto {
  @ApiProperty({ minimum: 1, maximum: 5 }) @IsInt() @Min(1) @Max(5) stars: number;
  @ApiPropertyOptional({ type: [String], description: 'Topshiruvchi: ' + SUPPLIER_TAGS.join(', ') + '. Yig\'uvchi: ' + COLLECTOR_TAGS.join(', ') })
  @IsOptional()
  @IsArray()
  @IsIn([...SUPPLIER_TAGS, ...COLLECTOR_TAGS], { each: true })
  @ArrayMaxSize(5)
  tags?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 500) comment?: string;
}

export class MessageDto {
  @ApiProperty() @IsString() @Length(1, 1000) body: string;
}
