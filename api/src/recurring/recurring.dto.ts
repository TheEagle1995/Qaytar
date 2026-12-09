import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsInt, IsLatitude, IsLongitude, IsString, IsUUID, Length, Max, Min, ValidateNested } from 'class-validator';
import { RequestItemDto } from '../requests/requests.dto';

export class CreateRecurringDto {
  @ApiProperty() @IsUUID() collectorId: string;
  @ApiProperty({ minimum: 1, maximum: 7, description: '1=Dushanba … 7=Yakshanba' }) @IsInt() @Min(1) @Max(7) weekday: number;
  @ApiProperty({ description: 'Kun boshidan daqiqa (Toshkent vaqti), masalan 600 = 10:00' })
  @IsInt() @Min(0) @Max(1439) windowStartMin: number;
  @ApiProperty() @IsInt() @Min(1) @Max(1440) windowEndMin: number;
  @ApiProperty() @IsLatitude() lat: number;
  @ApiProperty() @IsLongitude() lng: number;
  @ApiProperty() @IsString() @Length(3, 200) addressText: string;

  @ApiProperty({ type: [RequestItemDto] })
  @ValidateNested({ each: true })
  @Type(() => RequestItemDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(9)
  items: RequestItemDto[];
}
