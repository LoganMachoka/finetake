import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';

export class CreateGalleryDto {
  @ApiProperty() @IsString() @Length(2, 120) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) location?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() eventDate?: string;
  @ApiPropertyOptional({ description: 'KES per photo (whole shillings, minimum 1). Defaults to server DEFAULT_PHOTO_PRICE_KES.' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) priceKes?: number;
}

// Every create field becomes optional (validators preserved), plus publish state.
export class UpdateGalleryDto extends PartialType(CreateGalleryDto) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPublished?: boolean;
}