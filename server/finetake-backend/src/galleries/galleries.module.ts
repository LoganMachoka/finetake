import { Module } from '@nestjs/common';
import { GalleriesController } from './galleries.controller';
import { GalleriesService } from './galleries.service';
import { FinetakeCloudinaryModule } from 'src/storage/storage.module';

@Module({
  imports: [FinetakeCloudinaryModule],
  controllers: [GalleriesController],
  providers: [GalleriesService],
})
export class GalleriesModule {}