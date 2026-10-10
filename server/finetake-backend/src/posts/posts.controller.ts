import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { CurrentUser, Public } from '../common/decorators';
import { CursorPageDto } from '../common/dto/pagination.dto';
import { AuthUser } from '../common/types';
import { CreateCommentDto, CreatePostDto, FeedQueryDto } from './dto/posts.dto';
import { PostsService } from './posts.service';

@ApiTags('Feed & Posts')
@ApiBearerAuth()
@Controller()
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Public() @Get('posts')
  @ApiOperation({ summary: 'Social feed. Sections: FOR_YOU, FOLLOWING, PHOTOGRAPHERS, EDITORS, STUDIOS, POPULAR. Cursor-paginated.' })
  feed(@Query() q: FeedQueryDto, @CurrentUser() me?: AuthUser) { return this.posts.feed(q, me?.id); }

  @Get('me/saved') savedPosts(@CurrentUser() me: AuthUser, @Query() q: CursorPageDto) { return this.posts.savedPosts(me.id, q); }

  @Public() @Get('posts/:id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() me?: AuthUser) { return this.posts.get(id, me?.id); }

  @Post('posts')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create a post with 1-10 images (JPEG/PNG/WebP, <=15MB each)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['caption', 'media'], properties: {
    caption: { type: 'string' }, location: { type: 'string' }, cta: { type: 'string', enum: ['NONE', 'VIEW_GALLERY', 'BOOK_PHOTOGRAPHER', 'HIRE_EDITOR', 'BUY_PHOTO', 'ORDER_PRINT'] },
    galleryId: { type: 'string', format: 'uuid' }, media: { type: 'array', items: { type: 'string', format: 'binary' } } } } })
  @UseInterceptors(FilesInterceptor('media', 10, { storage: memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 10 } }))
  create(@CurrentUser() me: AuthUser, @Body() dto: CreatePostDto, @UploadedFiles() files: Express.Multer.File[]) { return this.posts.create(me, dto, files); }

  @Delete('posts/:id') @HttpCode(204)
  remove(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.posts.remove(me, id); }

  @Post('posts/:id/like') @HttpCode(200) like(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.posts.like(me.id, id); }
  @Delete('posts/:id/like') unlike(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.posts.unlike(me.id, id); }
  @Post('posts/:id/save') @HttpCode(200) save(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.posts.save(me.id, id); }
  @Delete('posts/:id/save') unsave(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.posts.unsave(me.id, id); }

  @Public() @Get('posts/:id/comments')
  comments(@Param('id', ParseUUIDPipe) id: string, @Query() q: CursorPageDto) { return this.posts.comments(id, q); }
  @Post('posts/:id/comments') @Throttle({ default: { limit: 30, ttl: 60_000 } })
  addComment(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateCommentDto) { return this.posts.addComment(me.id, id, dto); }
  @Delete('posts/:id/comments/:commentId') @HttpCode(204)
  removeComment(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('commentId', ParseUUIDPipe) cid: string) { return this.posts.removeComment(me, id, cid); }
}
