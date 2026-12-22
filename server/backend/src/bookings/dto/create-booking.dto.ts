import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';

export class CreateBookingDto {
  @ApiProperty()
  @IsUUID()
  serviceId: string;

  @ApiProperty()
  @IsUUID()
  packageId: string;

  @ApiProperty({ example: '2026-12-20T09:00:00+03:00' })
  @IsDateString()
  startAt: string;

  @ApiProperty({ example: 'Wedding photography' })
  @IsString()
  @Length(3, 150)
  eventTitle: string;

  @ApiProperty({ example: 'Nairobi, Kenya' })
  @IsString()
  @Length(3, 200)
  location: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  eventDetails?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  customerNotes?: string;
}