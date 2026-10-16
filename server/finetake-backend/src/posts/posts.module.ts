import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { FinetakeCloudinaryModule } from 'src/shared/cloudinary/cloudinary.module';

@Module({
  imports: [
    PrismaModule,
    FinetakeCloudinaryModule,
  ],
  controllers: [PostsController],
  providers: [PostsService],
  exports: [PostsService],
})
export class PostsModule {}