import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsDateString, IsEnum, IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional,
  IsPositive, IsString, Length, Max, Min, ValidateNested,
} from 'class-validator';
import { QuantityUnit, RequestKind } from '../generated/prisma/enums';
import { RULES } from '../config/business-rules';

export class RequestItemDto {
  @ApiProperty({ example: 'CARDBOARD' }) @IsString() materialId: string;
  @ApiProperty({ example: 20 }) @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() @Max(50_000) estQuantity: number;
  @ApiProperty({ enum: QuantityUnit }) @IsEnum(QuantityUnit) estUnit: QuantityUnit;
}

export class WindowDto {
  @ApiProperty() @IsDateString() windowStart: string;
  @ApiProperty() @IsDateString() windowEnd: string;
}

export class CreateRequestDto extends WindowDto {
  @ApiProperty({ enum: RequestKind, default: 'SALE' }) @IsEnum(RequestKind) kind: RequestKind;
  @ApiProperty() @IsLatitude() lat: number;
  @ApiProperty() @IsLongitude() lng: number;
  @ApiProperty() @IsString() @Length(3, 200) addressText: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 500) note?: string;

  @ApiProperty({ type: [RequestItemDto] })
  @ValidateNested({ each: true })
  @Type(() => RequestItemDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(9)
  items: RequestItemDto[];

  @ApiProperty({ type: [String], description: 'REQUEST_PHOTO maqsadida yuklangan fayl kalitlari' })
  @IsString({ each: true })
  @ArrayMinSize(RULES.request.minPhotos)
  @ArrayMaxSize(RULES.request.maxPhotos)
  photoKeys: string[];
}

export class FeedQueryDto {
  @ApiPropertyOptional({ description: 'Joriy joylashuv; berilmasa profildagi baza nuqtasi' })
  @IsOptional() @Type(() => Number) @IsLatitude() lat?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsLongitude() lng?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() materialId?: string;
  @ApiPropertyOptional({ default: 20 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
  @ApiPropertyOptional({ default: 0 }) @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000) offset = 0;
}
