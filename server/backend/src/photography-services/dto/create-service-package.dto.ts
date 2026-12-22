import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateServicePackageDto {
  @ApiProperty({ example: 'Premium Wedding Package' })
  @IsString()
  @Length(3, 100)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiProperty({ example: 45000 })
  @IsInt()
  @Min(100)
  @Max(10000000)
  priceKes: number;

  @ApiPropertyOptional({ example: 10000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000000)
  depositKes?: number;

  @ApiProperty({ example: 360 })
  @IsInt()
  @Min(30)
  @Max(1440)
  durationMinutes: number;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  maxEditedPhotos?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  includesTravel?: boolean;

  @ApiPropertyOptional({
    example: ['Full-day coverage', 'Edited photographs', 'Online gallery'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(150, { each: true })
  deliverables?: string[];
}