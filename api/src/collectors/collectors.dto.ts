import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsBoolean, IsEnum, IsIn, IsInt, IsLatitude, IsLongitude, IsOptional, IsString,
  Length, Matches, Max, Min, ValidateIf, ValidateNested,
} from 'class-validator';
import { CollectorKind, VehicleType } from '../generated/prisma/enums';
import { RULES } from '../config/business-rules';

export class CreateCollectorProfileDto {
  @ApiProperty({ enum: CollectorKind }) @IsEnum(CollectorKind) kind: CollectorKind;
  @ApiProperty() @IsString() @Length(2, 60) displayName: string;

  @ApiPropertyOptional() @ValidateIf((o) => o.kind === 'COMPANY') @IsString() @Length(2, 120) companyName?: string;

  @ApiPropertyOptional({ description: 'STIR — 9 raqam, COMPANY uchun majburiy' })
  @ValidateIf((o) => o.kind === 'COMPANY')
  @Matches(/^\d{9}$/, { message: 'STIR 9 ta raqamdan iborat' })
  tin?: string;

  @ApiProperty({ enum: VehicleType }) @IsEnum(VehicleType) vehicle: VehicleType;
  @ApiProperty({ minimum: 500, maximum: 30000 }) @IsInt() @Min(500) @Max(30_000) serviceRadiusM: number;
  @ApiProperty() @IsLatitude() baseLat: number;
  @ApiProperty() @IsLongitude() baseLng: number;
}

export class UpdateCollectorProfileDto extends PartialType(CreateCollectorProfileDto) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isAvailable?: boolean;
}

export class PriceItemDto {
  @ApiProperty() @IsString() materialId: string;
  @ApiProperty({ nullable: true, description: 'null — materialni ro\'yxatdan olib tashlash' })
  @ValidateIf((o) => o.pricePerKg !== null)
  @IsInt()
  @Min(0)
  @Max(RULES.pricing.maxPricePerKg)
  pricePerKg: number | null;
}

export class SetPricesDto {
  @ApiProperty({ type: [PriceItemDto] })
  @ValidateNested({ each: true })
  @Type(() => PriceItemDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  items: PriceItemDto[];
}

export const DOC_KINDS = ['PASSPORT', 'SELFIE', 'TIN_CERTIFICATE', 'LICENSE'] as const;

export class VerificationDocDto {
  @ApiProperty({ enum: DOC_KINDS }) @IsIn(DOC_KINDS) kind: (typeof DOC_KINDS)[number];
  @ApiProperty() @IsString() fileKey: string;
}

export class SubmitVerificationDto {
  @ApiProperty({ type: [VerificationDocDto] })
  @ValidateNested({ each: true })
  @Type(() => VerificationDocDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  documents: VerificationDocDto[];
}
