import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res, StreamableFile, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import { CurrentUser, Public, Roles } from '../common/decorators';
import { CursorPageDto } from '../common/dto/pagination.dto';
import { AuthUser } from '../common/types';
import { CreateGalleryDto, UpdateGalleryDto } from './dto/galleries.dto';
import { GalleriesService } from './galleries.service';

@ApiTags('Galleries & Photos')
@ApiBearerAuth()
@Controller()
export class GalleriesController {
  constructor(private readonly galleries: GalleriesService) {}

  @Roles('PHOTOGRAPHER', 'STUDIO') @Post('galleries')
  create(@CurrentUser() me: AuthUser, @Body() dto: CreateGalleryDto) { return this.galleries.create(me, dto); }

  @Roles('PHOTOGRAPHER', 'STUDIO') @Get('me/galleries')
  mine(@CurrentUser() me: AuthUser, @Query() q: CursorPageDto) { return this.galleries.mine(me, q); }

  @Roles('PHOTOGRAPHER', 'STUDIO') @Patch('galleries/:id')
  update(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGalleryDto) { return this.galleries.update(me, id, dto); }

  @Public() @Get('users/:handle/galleries')
  byCreator(@Param('handle') handle: string, @Query() q: CursorPageDto) { return this.galleries.byCreator(handle, q); }

  @Public() @Get('galleries/:id')
  @ApiOperation({ summary: 'Gallery with protected (watermarked, low-res) thumbnails and per-photo `unlocked` flag' })
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() me?: AuthUser) { return this.galleries.detail(id, me); }

  @Roles('PHOTOGRAPHER', 'STUDIO') @Post('galleries/:id/photos')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Upload up to 20 photos. Originals stay private; a watermarked thumbnail is generated.' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { photos: { type: 'array', items: { type: 'string', format: 'binary' } } } } })
  @UseInterceptors(FilesInterceptor('photos', 20, { storage: memoryStorage(), limits: { fileSize: 25 * 1024 * 1024, files: 20 } }))
  addPhotos(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFiles() files: Express.Multer.File[]) { return this.galleries.addPhotos(me, id, files); }

  @Get('me/photos')
  @ApiOperation({ summary: 'My Photos: purchased photographs (private by default)' })
  myPhotos(@CurrentUser() me: AuthUser, @Query() q: CursorPageDto) { return this.galleries.myPhotos(me, q); }

  @Get('photos/:id/download')
  @ApiOperation({ summary: 'Download the full-resolution original (owner or purchaser only)' })
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async download(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const { stream, mime } = await this.galleries.originalFor(me, id);
    res.set({ 'Content-Type': mime, 'Content-Disposition': `attachment; filename="finetake-${id}.jpg"` });
    return new StreamableFile(stream);
  }

  @Public() @Get('media/:id') @HttpCode(200)
  @ApiOperation({ summary: 'Serve public media (post images, protected thumbnails, avatars). Originals are never served here.' })
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  async media(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const { stream, mime } = await this.galleries.publicAsset(id);
    res.set({ 'Content-Type': mime, 'Cache-Control': 'public, max-age=31536000, immutable' });
    return new StreamableFile(stream);
  }
}
