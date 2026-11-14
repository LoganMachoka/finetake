
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Redirect,
  Res,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { memoryStorage } from 'multer';

import { CurrentUser, Public, Roles } from '../common/decorators';
import { CursorPageDto } from '../common/dto/pagination.dto';
import { AuthUser } from '../common/types';
import { CreateGalleryDto, UpdateGalleryDto } from './dto/galleries.dto';
import { GalleriesService } from './galleries.service';
import { SearchGalleryCustomersDto } from './dto/search-gallery-customers.dto';

@ApiTags('Galleries & Photos')
@ApiBearerAuth()
@Controller()
export class GalleriesController {
  constructor(private readonly galleries: GalleriesService) {}

  @Roles('PHOTOGRAPHER', 'STUDIO')
  @Post('galleries')
  create(
    @CurrentUser() me: AuthUser,
    @Body() dto: CreateGalleryDto,
  ) {
    return this.galleries.create(me, dto);
  }

  @Roles('PHOTOGRAPHER', 'STUDIO')
  @Get('me/galleries')
  mine(
    @CurrentUser() me: AuthUser,
    @Query() q: CursorPageDto,
  ) {
    return this.galleries.mine(me, q);
  }

  @Roles('PHOTOGRAPHER', 'STUDIO')
  @Get('galleries/customers')
  @ApiOperation({
    summary: 'Search active customer accounts for gallery access',
  })
  customers(@Query() q: SearchGalleryCustomersDto) {
    return this.galleries.searchCustomers(
      {
        cursor: q.cursor,
        limit: q.limit,
      },
      q.q,
    );
  }

  @Roles('CUSTOMER')
  @Get('me/shared-galleries')
  @ApiOperation({
    summary: 'Private galleries shared with the authenticated customer',
  })
  sharedWithMe(
    @CurrentUser() me: AuthUser,
    @Query() q: CursorPageDto,
  ) {
    return this.galleries.sharedWithMe(me, q);
  }

  @Roles('PHOTOGRAPHER', 'STUDIO')
  @Patch('galleries/:id')
  update(
    @CurrentUser() me: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateGalleryDto,
  ) {
    return this.galleries.update(me, id, dto);
  }

  @Public()
  @Get('users/:handle/galleries')
  byCreator(
    @Param('handle') handle: string,
    @Query() q: CursorPageDto,
  ) {
    return this.galleries.byCreator(handle, q);
  }

  @Public()
  @Get('galleries/:id')
  @ApiOperation({
    summary:
      'Gallery details. Public galleries are visible to everyone; private galleries require owner or linked-customer access.',
  })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() me?: AuthUser,
  ) {
    return this.galleries.detail(id, me);
  }

  @Roles('PHOTOGRAPHER', 'STUDIO')
  @Post('galleries/:id/photos')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Upload up to 20 photos. Originals remain private.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        photos: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @UseInterceptors(
    FilesInterceptor('photos', 20, {
      storage: memoryStorage(),
      limits: {
        fileSize: 25 * 1024 * 1024,
        files: 20,
      },
    }),
  )
  addPhotos(
    @CurrentUser() me: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    return this.galleries.addPhotos(me, id, files);
  }

  @Get('me/photos')
  @ApiOperation({
    summary: 'My Photos: purchased photographs',
  })
  myPhotos(
    @CurrentUser() me: AuthUser,
    @Query() q: CursorPageDto,
  ) {
    return this.galleries.myPhotos(me, q);
  }

  @Get('photos/:id/download')
  @ApiOperation({
    summary: 'Download the full-resolution original. Owner or purchaser only.',
  })
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async download(
    @CurrentUser() me: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { stream, mime, filename } =
      await this.galleries.originalFor(me, id);

    res.set({
      'Content-Type': mime,
      'Content-Disposition': `attachment; filename="${filename}"`,
    });

    return new StreamableFile(stream);
  }

  @Public()
  @Get('photos/:id/thumbnail')
  @ApiOperation({ summary: 'Get an authorized photo thumbnail' })
  async thumbnail(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
    @CurrentUser() me?: AuthUser,
  ) {
    const result = await this.galleries.thumbnailFor(me, id);
  
    res.setHeader('Content-Type', result.mime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
  
    result.stream.pipe(res);
  }


  @Public()
  @Get('media/:id')
  @Redirect()
  async media(@Param('id', ParseUUIDPipe) id: string) {
    return {
      url: await this.galleries.publicAssetUrl(id),
      statusCode: 302,
    };
  }
}
