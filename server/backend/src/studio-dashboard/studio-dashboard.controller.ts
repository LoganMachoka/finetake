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
  import { StudioDashboardGuard } from './studio-dashboard.guard';
  import { StudioDashboardService } from './studio-dashboard.service';
  
  @Controller('studio/dashboard')
  @UseGuards(StudioDashboardGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  export class StudioDashboardController {
    constructor(
      private readonly dashboardService: StudioDashboardService,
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
  
    @Get('galleries')
    getGalleries(
      @Req() request: AuthedRequest,
      @Query() query: CursorPaginationDto,
    ) {
        if (!request.user) {
            throw new Error('User is not authenticated');
          }
      return this.dashboardService.getGalleries(
        request.user.id,
        query,
      );
    }
  }