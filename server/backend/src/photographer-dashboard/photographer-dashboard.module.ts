
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PhotographerDashboardController } from './photographer-dashboard.controller';
import { PhotographerDashboardGuard } from './photographer-dashboard.guard';
import { PhotographerDashboardService } from './photographer-dashboard.service';

@Module({
  imports: [PrismaModule],
  controllers: [PhotographerDashboardController],
  providers: [
    PhotographerDashboardService,
    PhotographerDashboardGuard,
  ],
})
export class PhotographerDashboardModule {}
