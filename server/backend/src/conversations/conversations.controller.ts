/* eslint-disable prettier/prettier */
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import type { Express } from 'express';

import { ConversationsService } from './conversations.service';
import {
  FinetakeCloudinaryService,
  FinetakeUploadType,
} from 'src/shared/cloudinary/cloudinary.service';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RequestWithUser } from 'src/interfaces/requestWithUser.interface';
import { GetRecentConversationsDto } from './dto/getRecentConversationsDto';
import { MessageAttachment } from './dto/message-attachment.dto';
import { CreateConversationDto } from './dto/create-conversation';
import { SendConversationMessageDto } from './dto/1o1-send-message';
import { EditMessageDto } from './dto/edit-message.dto';

@Controller('conversations')
@UseGuards(JwtAuthGuard)
export class ConversationsController {
  constructor(
    private conv: ConversationsService,
    private cloudinaryService: FinetakeCloudinaryService,
  ) {}

  @Post()
  async create(
    @Req() req: RequestWithUser,
    @Body() dto: CreateConversationDto,
  ) {
    if (dto.isGroup || dto.participantIds?.length !== 1) {
      throw new BadRequestException(
        'Only one-on-one conversations are supported',
      );
    }
    const convo = await this.conv.createOneOnOne(
      req.user.id,
      dto.participantIds[0],
    );
    // Return the same flattened shape the client gets from GET /conversations/:id
    return this.conv.getConversation(convo.id, req.user.id);
  }

  @Get()
  async list(@Req() req: RequestWithUser) {
    return this.conv.listConversationsForUser(req.user.id);
  }

  // Static routes must stay above `:id` routes so they aren't captured as an id.
  @Get('recent')
  async getRecentConversations(
    @Req() req: RequestWithUser,
    @Query() dto: GetRecentConversationsDto,
  ) {
    return this.conv.getRecentConversations(req.user.id, dto);
  }

  @Post('uploads/message')
  @UseInterceptors(FileInterceptor('file'))
  async uploadMessageAttachment(@UploadedFile() file: Express.Multer.File) {
    const result = await this.cloudinaryService.uploadMedia(
      file,
      FinetakeUploadType.RESOURCE_FILE,
    );

    return {
      url: result.secure_url,
      type: result.resource_type,
      name: file.originalname,
      size: file.size,
    };
  }

  @Get(':id/messages')
  async messages(
    @Req() req: RequestWithUser,
    @Param('id') id: string,
    @Query('limit') l?: string,
    @Query('cursor') cursor?: string,
  ) {
    await this.conv['ensureParticipant'](id, req.user.id);
    const limit = l ? parseInt(l, 10) : 50;
    return this.conv.getMessages(id, limit, cursor);
  }

  @Post(':id/read')
  async markRead(@Req() req: RequestWithUser, @Param('id') id: string) {
    return this.conv.markAsRead(id, req.user.id);
  }

  @Post(':id/messages')
  @UseInterceptors(FilesInterceptor('attachments'))
  async postMessage(
    @Req() req: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: SendConversationMessageDto,
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    dto.conversationId = id;

    let attachments: MessageAttachment[] | null = null;

    if (files && files.length > 0) {
      attachments = [];

      for (const file of files) {
        const isMedia =
          file.mimetype.startsWith('image/') ||
          file.mimetype.startsWith('video/');
        const result = isMedia
          ? await this.cloudinaryService.uploadMedia(
              file,
              FinetakeUploadType.RESOURCE_FILE,
            )
          : await this.cloudinaryService.uploadRaw(
              file,
              FinetakeUploadType.RESOURCE_FILE,
            );

        attachments.push({
          url: result.secure_url,
          type: result.resource_type,
          name: file.originalname,
        });
      }
    }

    return this.conv.sendMessage(req.user.id, {
      ...dto,
      attachments,
    });
  }

  @Patch('messages/:id')
  @HttpCode(HttpStatus.OK)
  async editMessage(
    @Req() req: RequestWithUser,
    @Param('id') messageId: string,
    @Body() dto: EditMessageDto,
  ) {
    return this.conv.editMessage(req.user.id, messageId, dto.content);
  }

  @Delete('messages/:id')
  @HttpCode(HttpStatus.OK)
  async deleteMessage(
    @Req() req: RequestWithUser,
    @Param('id') messageId: string,
  ) {
    return this.conv.deleteMessage(req.user.id, messageId);
  }

  @Get(':id')
  async getOne(@Req() req: RequestWithUser, @Param('id') id: string) {
    return this.conv.getConversation(id, req.user.id);
  }
}