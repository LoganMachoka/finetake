import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';

export class PayForPhotoDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() photoId: string;

  @ApiProperty({ example: '0712345678', description: 'Safaricom number: 07XXXXXXXX, 01XXXXXXXX, +2547XXXXXXXX or 2547XXXXXXXX' })
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s-]/g, '') : value))
  @Matches(/^(?:\+?254|0)[17]\d{8}$/, { message: 'Enter a valid Safaricom phone number' })
  phone: string;

  @ApiPropertyOptional({ description: 'Client-generated key; retrying with the same key never double-charges' })
  @IsOptional() @IsString() @Length(8, 64) idempotencyKey?: string;
}
