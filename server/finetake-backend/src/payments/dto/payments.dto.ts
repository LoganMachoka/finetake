
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class PayForPhotoDto {
  @ApiProperty({
    format: 'uuid',
    description: 'ID of the published photo to purchase',
  })
  @IsUUID()
  photoId!: string;

  @ApiProperty({
    example: '0712345678',
    description:
      'Safaricom mobile number: 07XXXXXXXX, 01XXXXXXXX, +2547XXXXXXXX or 2547XXXXXXXX',
  })
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.replace(/[\s-]/g, '')
      : value,
  )
  @IsString()
  @IsNotEmpty()
  @Matches(/^(?:\+?254|0)[17]\d{8}$/, {
    message: 'Enter a valid Safaricom phone number',
  })
  phone!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Client-generated UUID. Reuse the same key when retrying the same payment request.',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsUUID()
  @MinLength(8)
  @MaxLength(64)
  idempotencyKey!: string;
}
