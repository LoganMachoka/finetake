
import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export enum GalleryVisibility {
  PUBLIC = 'PUBLIC',
  PRIVATE = 'PRIVATE',
}

export class CreateGalleryDto {
  @ApiProperty()
  @IsString()
  @Length(2, 120)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  eventDate?: string;

  @ApiPropertyOptional({
    description: 'KES per photo. Whole shillings, minimum 1.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  priceKes?: number;

  @ApiPropertyOptional({
    enum: GalleryVisibility,
    default: GalleryVisibility.PUBLIC,
  })
  @IsOptional()
  @IsEnum(GalleryVisibility)
  visibility?: GalleryVisibility;

  @ApiPropertyOptional({
    type: [String],
    description: 'Customer account UUIDs allowed to access this gallery.',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  accessUserIds?: string[];
}

export class UpdateGalleryDto extends PartialType(CreateGalleryDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}
