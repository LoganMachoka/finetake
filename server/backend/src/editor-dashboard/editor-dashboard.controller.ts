
import {
    Controller,
    Get,
    Query,
    Req,
    UseGuards,
  } from '@nestjs/common';
  import { Throttle } from '@nestjs/throttler';
  import type { AuthedRequest } from '../common/types';
  import { CursorPaginationDto } from '../photographer-dashboard/dto/cursor-pagination.dto';
  import { EditorDashboardGuard } from './editor-dashboard.guard';
  import { EditorDashboardService } from './editor-dashboard.service';
  
  @Controller('editor/dashboard')
  @UseGuards(EditorDashboardGuard)
  @Throttle({
    default: {
      limit: 30,
      ttl: 60_000,
    },
  })
  export class EditorDashboardController {
    constructor(
      private readonly dashboardService: EditorDashboardService,
    ) {}
  
    @Get('overview')
    getOverview(@Req() request: AuthedRequest) {
        if (!request.user) {
            throw new Error('User is not authenticated');
          }
      return this.dashboardService.getOverview(
        request.user.id,
      );
    }
  
    @Get('posts')
    getPosts(
      @Req() request: AuthedRequest,
      @Query() query: CursorPaginationDto,
    ) {
        if (!request.user) {
            throw new Error('User is not authenticated');
          }
      return this.dashboardService.getPosts(
        request.user.id,
        query,
      );
    }
  }
  