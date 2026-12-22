import {
    Body,
    Controller,
    Delete,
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
  
  import { CurrentUser, Public, Roles } from '../common/decorators';
  import { AuthUser } from '../common/types';
  import { CursorPageDto } from '../common/dto/pagination.dto';
  
  import { CreatePhotographyServiceDto } from './dto/create-photography-service.dto';
  import { UpdatePhotographyServiceDto } from './dto/update-photography-service.dto';
  import { CreateServicePackageDto } from './dto/create-service-package.dto';
  import { UpdateServicePackageDto } from './dto/update-service-package.dto';
  
  import { PhotographyServicesService } from './photography-services.service';
  
  @ApiTags('Photography Services')
  @ApiBearerAuth()
  @Controller('photography-services')
  export class PhotographyServicesController {
    constructor(
      private readonly services: PhotographyServicesService,
    ) {}
  
    // ==========================================================
    // CREATE SERVICE
    // POST /photography-services
    // ==========================================================
  
    @Post()
    @Roles('PHOTOGRAPHER')
    @ApiOperation({ summary: 'Create a photography service' })
    create(
      @CurrentUser() user: AuthUser,
      @Body() dto: CreatePhotographyServiceDto,
    ) {
      return this.services.create(user, dto);
    }
  
    // ==========================================================
    // MY SERVICES
    // GET /photography-services/me
    // ==========================================================
  
    @Get('me')
    @Roles('PHOTOGRAPHER')
    @ApiOperation({ summary: 'Get my photography services' })
    findMine(
      @CurrentUser() user: AuthUser,
      @Query() pagination: CursorPageDto,
    ) {
      return this.services.findMine(user, pagination);
    }

    // ==========================================================
// PUBLIC PHOTOGRAPHER SERVICES
// GET /photography-services/creator/:handle
// ==========================================================

@Public()
@Get('creator/:handle')
@ApiOperation({
  summary: 'Get published photography services by photographer',
})
findByCreator(
  @Param('handle') handle: string,
) {
  return this.services.findByCreator(handle);
}
  
    // ==========================================================
    // PUBLIC SERVICE DISCOVERY
    // GET /photography-services
    // ==========================================================
  
    @Public()
    @Get()
    @ApiOperation({ summary: 'Discover published photography services' })
    discover(
      @Query() pagination: CursorPageDto,
      @Query('category') category?: string,
      @Query('location') location?: string,
    ) {
      return this.services.discover(
        pagination,
        category,
        location,
      );
    }
  
    // ==========================================================
    // CREATE PACKAGE
    // POST /photography-services/:id/packages
    // ==========================================================
  
    @Post(':id/packages')
    @Roles('PHOTOGRAPHER')
    createPackage(
      @CurrentUser() user: AuthUser,
      @Param('id', ParseUUIDPipe) serviceId: string,
      @Body() dto: CreateServicePackageDto,
    ) {
      return this.services.createPackage(
        user,
        serviceId,
        dto,
      );
    }
  
    // ==========================================================
    // UPDATE PACKAGE
    // PATCH /photography-services/:id/packages/:packageId
    // ==========================================================
  
    @Patch(':id/packages/:packageId')
    @Roles('PHOTOGRAPHER')
    updatePackage(
      @CurrentUser() user: AuthUser,
      @Param('id', ParseUUIDPipe) serviceId: string,
      @Param('packageId', ParseUUIDPipe) packageId: string,
      @Body() dto: UpdateServicePackageDto,
    ) {
      return this.services.updatePackage(
        user,
        serviceId,
        packageId,
        dto,
      );
    }
  
    // ==========================================================
    // DEACTIVATE PACKAGE
    // DELETE /photography-services/:id/packages/:packageId
    // ==========================================================
  
    @Delete(':id/packages/:packageId')
    @Roles('PHOTOGRAPHER')
    deactivatePackage(
      @CurrentUser() user: AuthUser,
      @Param('id', ParseUUIDPipe) serviceId: string,
      @Param('packageId', ParseUUIDPipe) packageId: string,
    ) {
      return this.services.deactivatePackage(
        user,
        serviceId,
        packageId,
      );
    }
  
    // ==========================================================
    // PUBLISH SERVICE
    // PATCH /photography-services/:id/publish
    // ==========================================================
  
    @Patch(':id/publish')
    @Roles('PHOTOGRAPHER')
    publish(
      @CurrentUser() user: AuthUser,
      @Param('id', ParseUUIDPipe) id: string,
    ) {
      return this.services.publish(user, id);
    }
  
    // ==========================================================
    // ARCHIVE SERVICE
    // PATCH /photography-services/:id/archive
    // ==========================================================
  
    @Patch(':id/archive')
    @Roles('PHOTOGRAPHER')
    archive(
      @CurrentUser() user: AuthUser,
      @Param('id', ParseUUIDPipe) id: string,
    ) {
      return this.services.archive(user, id);
    }
  
    // ==========================================================
    // UPDATE SERVICE
    // PATCH /photography-services/:id
    // ==========================================================
  
    @Patch(':id')
    @Roles('PHOTOGRAPHER')
    update(
      @CurrentUser() user: AuthUser,
      @Param('id', ParseUUIDPipe) id: string,
      @Body() dto: UpdatePhotographyServiceDto,
    ) {
      return this.services.update(user, id, dto);
    }
  
    // ==========================================================
    // PUBLIC SERVICE DETAILS
    // GET /photography-services/:id
    // ==========================================================
  
    @Public()
    @Get(':id')
    @ApiOperation({ summary: 'Get a published photography service' })
    findPublicById(
      @Param('id', ParseUUIDPipe) id: string,
    ) {
      return this.services.findPublicById(id);
    }
  }