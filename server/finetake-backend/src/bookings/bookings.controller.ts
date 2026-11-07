import {
    Body,
    Controller,
    Get,
    Param,
    ParseUUIDPipe,
    Patch,
    Post,
    Query,
  } from '@nestjs/common';
  import {
    ApiBearerAuth,
    ApiOperation,
    ApiTags,
  } from '@nestjs/swagger';
  import { ApiPropertyOptional } from '@nestjs/swagger';
  import { IsOptional, IsString, MaxLength } from 'class-validator';
  

  import { AuthUser } from '../common/types';
  
  import { BookingsService } from './bookings.service';
  import { CreateBookingDto } from './dto/create-booking.dto';
  import { ListBookingsQueryDto } from './dto/list-bookings-query.dto';
import { Roles, CurrentUser } from 'src/common/decorators';
  
  class BookingActionDto {
    @ApiPropertyOptional({ maxLength: 500 })
    @IsOptional()
    @IsString()
    @MaxLength(500)
    reason?: string;
  }
  
  @ApiTags('Bookings')
  @ApiBearerAuth()
  @Controller('bookings')
  export class BookingsController {
    constructor(private readonly bookingsService: BookingsService) {}
  
    @Post()
    @Roles('CUSTOMER')
    @ApiOperation({ summary: 'Create a photography booking request' })
    create(
      @CurrentUser() user: AuthUser,
      @Body() dto: CreateBookingDto,
    ) {
      return this.bookingsService.create(user, dto);
    }
    
    @Get('me')
    @ApiOperation({ summary: 'List bookings belonging to the authenticated user' })
    listMine(
      @CurrentUser() user: AuthUser,
      @Query() query: ListBookingsQueryDto,
    ) {
      return this.bookingsService.listMine(user, query);
    }
  
    @Get(':id')
    @ApiOperation({ summary: 'Get a booking visible to the authenticated user' })
    getOne(
      @CurrentUser() user: AuthUser,
      @Param('id', new ParseUUIDPipe()) id: string,
    ) {
      return this.bookingsService.getOne(id, user);
    }
  
    @Patch(':id/accept')
    @Roles('PHOTOGRAPHER')
    @ApiOperation({ summary: 'Accept a customer booking request' })
    accept(
      @CurrentUser() user: AuthUser,
      @Param('id', new ParseUUIDPipe()) id: string,
    ) {
      return this.bookingsService.accept(id, user);
    }
  
    @Patch(':id/reject')
    @Roles('PHOTOGRAPHER')
    @ApiOperation({ summary: 'Reject a customer booking request' })
    reject(
      @CurrentUser() user: AuthUser,
      @Param('id', new ParseUUIDPipe()) id: string,
      @Body() dto: BookingActionDto,
    ) {
      return this.bookingsService.reject(id, user, dto.reason);
    }
  
    @Patch(':id/cancel')
    @ApiOperation({ summary: 'Cancel a pending or accepted booking' })
    cancel(
      @CurrentUser() user: AuthUser,
      @Param('id', new ParseUUIDPipe()) id: string,
      @Body() dto: BookingActionDto,
    ) {
      return this.bookingsService.cancel(id, user, dto.reason);
    }
  
    @Patch(':id/start')
    @Roles('PHOTOGRAPHER')
    @ApiOperation({ summary: 'Mark a confirmed photography session as started' })
    start(
      @CurrentUser() user: AuthUser,
      @Param('id', new ParseUUIDPipe()) id: string,
    ) {
      return this.bookingsService.start(id, user);
    }
  
    @Patch(':id/complete')
    @Roles('PHOTOGRAPHER')
    @ApiOperation({ summary: 'Complete an ongoing photography session' })
    complete(
      @CurrentUser() user: AuthUser,
      @Param('id', new ParseUUIDPipe()) id: string,
    ) {
      return this.bookingsService.complete(id, user);
    }
  }