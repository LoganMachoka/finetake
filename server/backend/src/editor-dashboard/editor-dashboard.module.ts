import { Module } from '@nestjs/common';
import { EditorDashboardController } from './editor-dashboard.controller';
import { EditorDashboardService } from './editor-dashboard.service';

@Module({
  controllers: [EditorDashboardController],
  providers: [EditorDashboardService]
})
export class EditorDashboardModule {}
