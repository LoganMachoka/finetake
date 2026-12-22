
import {
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import { PostCta } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';
import { CursorPageDto } from '../../common/dto/pagination.dto';
import { Transform } from 'class-transformer';
import { toArray } from 'rxjs';
import { MAX_IMAGES_PER_POST } from '../posts.constants';

export const SECTIONS = [
  'FOR_YOU',
  'FOLLOWING',
  'PHOTOGRAPHERS',
  'EDITORS',
  'STUDIOS',
  'POPULAR',
] as const;

export class FeedQueryDto extends CursorPageDto {
  @ApiPropertyOptional({
    enum: SECTIONS,
    default: 'FOR_YOU',
  })
  @IsOptional()
  @IsIn([...SECTIONS])
  section: (typeof SECTIONS)[number] = 'FOR_YOU';

  @ApiPropertyOptional({
    description: 'Filter posts by creator handle',
    maxLength: 30,
  })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  author?: string;
}

export class CreatePostDto {
  @ApiProperty({
    description: 'Caption displayed with the post',
    maxLength: 2200,
  })
  @IsString()
  @Length(1, 2200)
  caption: string;

  @ApiPropertyOptional({
    description: 'Optional shoot or event location',
    maxLength: 120,
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @ApiPropertyOptional({
    enum: PostCta,
    default: 'NONE',
    description:
      'Action shown on the post, such as viewing a gallery or booking a creator',
  })
  @IsOptional()
  @IsEnum(PostCta)
  cta?: PostCta;

  @ApiPropertyOptional({
    description:
      'Published gallery owned by the current user; required for VIEW_GALLERY',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  galleryId?: string;
}

export class CreateCommentDto {
  @ApiProperty({
    description: 'Comment text',
    maxLength: 1000,
  })
  @IsString()
  @Length(1, 1000)
  body: string;
}

export class UpdateCommentDto {
  @ApiProperty({
    description: 'Updated comment text',
    maxLength: 1000,
  })
  @IsString()
  @Length(1, 1000)
  body: string;
}


export class UpdatePostDto {
  @ApiPropertyOptional({
    description: 'Updated caption displayed with the post',
    maxLength: 2200,
  })
  @IsOptional()
  @IsString()
  @Length(1, 2200)
  caption?: string;

  @ApiPropertyOptional({
    description: 'Updated shoot or event location',
    maxLength: 120,
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @ApiPropertyOptional({
    enum: PostCta,
    description: 'Updated call to action shown on the post',
  })
  @IsOptional()
  @IsEnum(PostCta)
  cta?: PostCta;

  @ApiPropertyOptional({
    description:
      'Published gallery id; required when cta is VIEW_GALLERY/BUY_PHOTO',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  galleryId?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Media (asset) ids to replace in place. The i-th uploaded file replaces the i-th id.',
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @ArrayMaxSize(MAX_IMAGES_PER_POST)
  @IsUUID('all', { each: true })
  replaceMediaIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Media (asset) ids to remove from the post.',
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @ArrayMaxSize(MAX_IMAGES_PER_POST)
  @IsUUID('all', { each: true })
  removeMediaIds?: string[];
}