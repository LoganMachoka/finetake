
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
  import { AdminDashboardGuard } from './admin-dashboard.guard';
  import { AdminDashboardService } from './admin-dashboard.service';
  
  @Controller('admin/dashboard')
  @UseGuards(AdminDashboardGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  export class AdminDashboardController {
    constructor(
      private readonly dashboardService: AdminDashboardService,
    ) {}
  
    @Get('overview')
    getOverview(@Req() request: AuthedRequest) {
        if (!request.user) {
            throw new Error('User is not authenticated');
          }
      return this.dashboardService.getOverview(
        request.user?.id,
      );
    }
  
    @Get('users')
    getUsers(
      @Req() request: AuthedRequest,
      @Query() query: CursorPaginationDto,
    ) {
        if (!request.user) {
            throw new Error('User is not authenticated');
          }
      return this.dashboardService.getUsers(
        request.user?.id ?? null,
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
        request.user?.id ?? null,
        query,
      );
    }
  
    @Get('payments')
    getPayments(
      @Req() request: AuthedRequest,
      @Query() query: CursorPaginationDto,
    ) {
        if (!request.user) {
            throw new Error('User is not authenticated');
          }
      return this.dashboardService.getPayments(
        request.user.id,
        query,
      );
    }
  
    @Get('audit-logs')
    getAuditLogs(
      @Req() request: AuthedRequest,
      @Query() query: CursorPaginationDto,
    ) {
        if (!request.user) {
            throw new Error('User is not authenticated');
          }
      return this.dashboardService.getAuditLogs(
        request.user.id,
        query,
      );
    }
  }
  