import { ApiProperty } from '@nestjs/swagger';
import { IsDateString } from 'class-validator';

export class AvailabilityQueryDto {
  @ApiProperty({ example: '2026-12-01' })
  @IsDateString()
  from: string;

  @ApiProperty({ example: '2026-12-31' })
  @IsDateString()
  to: string;
}