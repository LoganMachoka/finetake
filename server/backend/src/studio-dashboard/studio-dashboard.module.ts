import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StudioDashboardController } from './studio-dashboard.controller';
import { StudioDashboardGuard } from './studio-dashboard.guard';
import { StudioDashboardService } from './studio-dashboard.service';

@Module({
  imports: [PrismaModule],
  controllers: [StudioDashboardController],
  providers: [
    StudioDashboardGuard,
    StudioDashboardService,
  ],
})
export class StudioDashboardModule {}