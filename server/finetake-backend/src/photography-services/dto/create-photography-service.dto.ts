import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

export class CreatePhotographyServiceDto {
  @ApiProperty({ example: 'Wedding Photography' })
  @IsString()
  @Length(3, 120)
  title: string;

  @ApiProperty({
    example: 'Professional wedding photography for your special day.',
  })
  @IsString()
  @Length(10, 2000)
  description: string;

  @ApiProperty({ example: 'WEDDING' })
  @IsString()
  @Length(2, 60)
  category: string;

  @ApiPropertyOptional({ example: 'Nairobi, Kenya' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;
}