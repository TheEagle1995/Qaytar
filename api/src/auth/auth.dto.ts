import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';

export const UZ_PHONE = /^\+998\d{9}$/;

export class RequestOtpDto {
  @ApiProperty({ example: '+998901234567' })
  @Matches(UZ_PHONE, { message: 'Telefon +998XXXXXXXXX formatida bo\'lishi kerak' })
  phone: string;
}

export class VerifyOtpDto extends RequestOtpDto {
  @ApiProperty({ example: '123456' })
  @IsString()
  @Length(6, 6)
  code: string;
}

export class RefreshDto {
  @ApiProperty()
  @IsString()
  refreshToken: string;
}
