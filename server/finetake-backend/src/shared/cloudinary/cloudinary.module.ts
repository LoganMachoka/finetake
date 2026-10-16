
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { FinetakeCloudinaryService } from './cloudinary.service';

@Module({
  imports: [ConfigModule],
  providers: [FinetakeCloudinaryService],
  exports: [FinetakeCloudinaryService],
})
export class FinetakeCloudinaryModule {}
