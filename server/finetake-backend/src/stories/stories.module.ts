
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { FinetakeCloudinaryModule } from '../shared/cloudinary/cloudinary.module';
import { StoriesController } from './stories.controller';
import { StoriesService } from './stories.service';
import { StoriesScheduler } from './dto/stories.scheduler';

@Module({
  imports: [
    PrismaModule,
    FinetakeCloudinaryModule,
  ],
  controllers: [StoriesController],
  providers: [
    StoriesService,
    StoriesScheduler,
  ],
  exports: [StoriesService],
})
export class StoriesModule {}
