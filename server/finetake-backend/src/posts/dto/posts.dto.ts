import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PostCta } from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { CursorPageDto } from '../../common/dto/pagination.dto';

export const SECTIONS = ['FOR_YOU', 'FOLLOWING', 'PHOTOGRAPHERS', 'EDITORS', 'STUDIOS', 'POPULAR'] as const;

export class FeedQueryDto extends CursorPageDto {
  @ApiPropertyOptional({ enum: SECTIONS, default: 'FOR_YOU' })
  @IsOptional() @IsIn(SECTIONS as unknown as string[]) section: (typeof SECTIONS)[number] = 'FOR_YOU';
  @ApiPropertyOptional({ description: 'Only posts by this creator handle' })
  @IsOptional() @IsString() @MaxLength(30) author?: string;
}

export class CreatePostDto {
  @ApiProperty({ maxLength: 2200 }) @IsString() @Length(1, 2200) caption: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) location?: string;
  @ApiPropertyOptional({ enum: PostCta, default: 'NONE' }) @IsOptional() @IsEnum(PostCta) cta?: PostCta;
  @ApiPropertyOptional({ description: 'Required for VIEW_GALLERY; must be one of your published galleries' })
  @IsOptional() @IsUUID() galleryId?: string;
}

export class CreateCommentDto {
  @ApiProperty({ maxLength: 1000 }) @IsString() @Length(1, 1000) body: string;
}
