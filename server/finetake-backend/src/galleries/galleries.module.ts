import { Module } from '@nestjs/common';
import { GalleriesController } from './galleries.controller';
import { GalleriesService } from './galleries.service';
import { FinetakeCloudinaryModule } from 'src/shared/cloudinary/cloudinary.module';

@Module({
  imports: [FinetakeCloudinaryModule],
  controllers: [GalleriesController],
  providers: [GalleriesService],
})
export class GalleriesModule {}