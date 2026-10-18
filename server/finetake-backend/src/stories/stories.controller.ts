import {
    BadRequestException,
    Body,
    Controller,
    Delete,
    Get,
    Param,
    Post,
    Req,
    UploadedFile,
    UseInterceptors,
  } from '@nestjs/common';
  import { FileInterceptor } from '@nestjs/platform-express';
  import { CreateStoryDto } from './dto/create-story.dto';
  import { StoriesService } from './stories.service';
  
  @Controller('stories')
  export class StoriesController {
    constructor(private readonly storiesService: StoriesService) {}
  
    @Post()
    @UseInterceptors(
      FileInterceptor('file', {
        limits: { fileSize: 50 * 1024 * 1024 },
      }),
    )
    create(
      @Req() req: any,
      @UploadedFile() file: Express.Multer.File,
      @Body() dto: CreateStoryDto,
    ) {
      if (!file) {
        throw new BadRequestException('A story file is required.');
      }
  
      return this.storiesService.createStory(
        req.user.id,
        file,
        dto.caption,
      );
    }
  
    @Get('feed')
    getFeed(@Req() req: any) {
      return this.storiesService.getFeed(req.user?.id);
    }
  
    @Get('mine')
    getMyStories(@Req() req: any) {
      return this.storiesService.getMyStories(req.user.id);
    }
  
    @Get(':id/views')
    getViews(@Param('id') id: string, @Req() req: any) {
      return this.storiesService.getStoryViews(id, req.user.id);
    }
  
    @Post(':id/view')
    recordView(@Param('id') id: string, @Req() req: any) {
      return this.storiesService.recordView(id, req.user.id);
    }
  
    @Get(':id')
    getStory(@Param('id') id: string, @Req() req: any) {
      return this.storiesService.getStory(id, req.user?.id);
    }
  
    @Delete(':id')
    deleteStory(@Param('id') id: string, @Req() req: any) {
      return this.storiesService.deleteStory(
        id,
        req.user.id,
        req.user.role === 'SUPER_ADMIN',
      );
    }
  }