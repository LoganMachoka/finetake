import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { FinetakeCloudinaryModule } from 'src/shared/cloudinary/cloudinary.module';
import { NotificationsModule } from 'src/notifications/notification.module';

@Module({
  imports: [
    PrismaModule,
    FinetakeCloudinaryModule,
    NotificationsModule,
  ],
  controllers: [PostsController],
  providers: [PostsService],
  exports: [PostsService],
})
export class PostsModule {}