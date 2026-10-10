import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { CursorPageDto } from '../../common/dto/pagination.dto';

export class UpdateProfileDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 60) displayName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) bio?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) location?: string;
}

export class DiscoverDto extends CursorPageDto {
  @ApiPropertyOptional({ enum: ['PHOTOGRAPHER', 'EDITOR', 'STUDIO'] })
  @IsOptional() @IsIn(['PHOTOGRAPHER', 'EDITOR', 'STUDIO']) role?: 'PHOTOGRAPHER' | 'EDITOR' | 'STUDIO';
  @ApiPropertyOptional({ description: 'Search by name or handle' })
  @IsOptional() @IsString() @MaxLength(60) q?: string;
}
