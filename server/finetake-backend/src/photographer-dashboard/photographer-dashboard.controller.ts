
import {
    Controller,
    Get,
    Query,
    Req,
    UseGuards,
  } from '@nestjs/common';
  import { Throttle } from '@nestjs/throttler';
  import type { AuthedRequest } from '../common/types';
  import { CursorPaginationDto } from './dto/cursor-pagination.dto';
  import { PhotographerDashboardGuard } from './photographer-dashboard.guard';
  import { PhotographerDashboardService } from './photographer-dashboard.service';
  
  @Controller('photographer/dashboard')
  @UseGuards(PhotographerDashboardGuard)
  @Throttle({
    default: {
      limit: 30,
      ttl: 60_000,
    },
  })
  export class PhotographerDashboardController {
    constructor(
      private readonly dashboardService: PhotographerDashboardService,
    ) {}
  
    @Get('overview')
    getOverview(@Req() request: AuthedRequest) {
      if (!request.user) {
        throw new Error('User is not authenticated');
      }
      return this.dashboardService.getOverview(request.user.id);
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
  
    @Get('photos')
    getPhotos(
      @Req() request: AuthedRequest,
      @Query() query: CursorPaginationDto,
    ) {
        if (!request.user) {
            throw new Error('User is not authenticated');
          }
      return this.dashboardService.getPhotos(
        request.user.id,
        query,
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
  
    @Get('transactions')
    getTransactions(
      @Req() request: AuthedRequest,
      @Query() query: CursorPaginationDto,
    ) {
      if (!request.user) {
        throw new Error('User is not authenticated');
      }
      return this.dashboardService.getTransactions(
        request.user.id,
        query,
      );
    }
  }
  