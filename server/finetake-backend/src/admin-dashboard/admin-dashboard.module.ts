
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AdminDashboardController } from './admin-dashboard.controller';
import { AdminDashboardGuard } from './admin-dashboard.guard';
import { AdminDashboardService } from './admin-dashboard.service';

@Module({
  imports: [PrismaModule],
  controllers: [AdminDashboardController],
  providers: [
    AdminDashboardGuard,
    AdminDashboardService,
  ],
})
export class AdminDashboardModule {}
