/* eslint-disable prettier/prettier */
import { Module } from '@nestjs/common';
import { ConversationsService } from './conversations.service';
import { ConversationsController } from './conversations.controller';
import { FinetakeCloudinaryModule } from 'src/shared/cloudinary/cloudinary.module';
import { NotificationsModule } from 'src/notifications/notification.module';

@Module({
  providers: [ConversationsService, FinetakeCloudinaryModule],
  controllers: [ConversationsController],
  imports: [FinetakeCloudinaryModule, NotificationsModule],
}) 
export class ConversationsModule {}
