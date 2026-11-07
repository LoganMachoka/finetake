import {
    Body,
    Controller,
    Delete,
    Get,
    Param,
    ParseUUIDPipe,
    Post,
    Query,
  } from '@nestjs/common';
  import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

  
  import { AvailabilityService } from './availability.service';
  import { CreateAvailabilityRuleDto } from './dto/create-availability-rule.dto';
  import { CreateAvailabilityExceptionDto } from './dto/create-availability-exception.dto';
  import { AvailabilityQueryDto } from './dto/availability-query.dto';
import { Roles, CurrentUser, Public } from 'src/common/decorators';
import { AuthUser } from 'src/common/types';
  
  @ApiTags('Photographer Availability')
  @Controller()
  export class AvailabilityController {
    constructor(private readonly availabilityService: AvailabilityService) {}
  
    @ApiBearerAuth()
    @Get('availability/me/rules')
    @Roles('PHOTOGRAPHER')
    @ApiOperation({ summary: 'Get your weekly availability rules' })
    listRules(@CurrentUser() user: AuthUser) {
      return this.availabilityService.listRules(user);
    }
  
    @ApiBearerAuth()
    @Post('availability/me/rules')
    @Roles('PHOTOGRAPHER')
    @ApiOperation({ summary: 'Create a weekly availability period' })
    createRule(
      @CurrentUser() user: AuthUser,
      @Body() dto: CreateAvailabilityRuleDto,
    ) {
      return this.availabilityService.createRule(user, dto);
    }
  
    @ApiBearerAuth()
    @Delete('availability/me/rules/:id')
    @Roles('PHOTOGRAPHER')
    @ApiOperation({ summary: 'Delete a weekly availability period' })
    deleteRule(
      @CurrentUser() user: AuthUser,
      @Param('id', new ParseUUIDPipe()) id: string,
    ) {
      return this.availabilityService.deleteRule(user, id);
    }
  
    @ApiBearerAuth()
    @Get('availability/me/exceptions')
    @Roles('PHOTOGRAPHER')
    @ApiOperation({ summary: 'Get your availability exceptions' })
    listExceptions(@CurrentUser() user: AuthUser) {
      return this.availabilityService.listExceptions(user);
    }
  
    @ApiBearerAuth()
    @Post('availability/me/exceptions')
    @Roles('PHOTOGRAPHER')
    @ApiOperation({ summary: 'Create a date-specific availability exception' })
    createException(
      @CurrentUser() user: AuthUser,
      @Body() dto: CreateAvailabilityExceptionDto,
    ) {
      return this.availabilityService.createException(user, dto);
    }
  
    @ApiBearerAuth()
    @Delete('availability/me/exceptions/:id')
    @Roles('PHOTOGRAPHER')
    @ApiOperation({ summary: 'Delete an availability exception' })
    deleteException(
      @CurrentUser() user: AuthUser,
      @Param('id', new ParseUUIDPipe()) id: string,
    ) {
      return this.availabilityService.deleteException(user, id);
    }
  
    @Public()
    @Get('photography-services/:serviceId/availability')
    @ApiOperation({ summary: 'View a photographer service availability schedule' })
    getPublicAvailability(
      @Param('serviceId', new ParseUUIDPipe()) serviceId: string,
      @Query() query: AvailabilityQueryDto,
    ) {
      return this.availabilityService.getPublicAvailability(serviceId, query);
    }
  }