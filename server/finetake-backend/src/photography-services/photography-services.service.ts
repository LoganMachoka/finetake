import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    NotFoundException,
  } from '@nestjs/common';
  
  import {
    PhotographyServiceStatus,
    Prisma,
    Role,
  } from '@prisma/client';
  
  import { PrismaService } from '../prisma/prisma.service';
  import { AuthUser } from '../common/types';
  import { CursorPageDto } from '../common/dto/pagination.dto';
  
  import { CreatePhotographyServiceDto } from './dto/create-photography-service.dto';
  import { UpdatePhotographyServiceDto } from './dto/update-photography-service.dto';
  import { CreateServicePackageDto } from './dto/create-service-package.dto';
  import { UpdateServicePackageDto } from './dto/update-service-package.dto';
  
  const SERVICE_INCLUDE = {
    packages: {
      where: { isActive: true },
      orderBy: { priceKes: 'asc' as const },
    },
    _count: {
      select: { bookings: true },
    },
  };
  
  @Injectable()
  export class PhotographyServicesService {
    constructor(private readonly prisma: PrismaService) {}
  
    // ==========================================================
    // CREATE SERVICE
    // ==========================================================
  
    async create(
      user: AuthUser,
      dto: CreatePhotographyServiceDto,
    ) {
      this.assertPhotographer(user);
  
      return this.prisma.photographyService.create({
        data: {
          ownerId: user.id,
          title: dto.title.trim(),
          description: dto.description.trim(),
          category: dto.category.trim().toUpperCase(),
          location: dto.location?.trim() || null,
          status: PhotographyServiceStatus.DRAFT,
        },
        include: SERVICE_INCLUDE,
      });
    }
  
    // ==========================================================
    // GET MY SERVICES
    // ==========================================================
  
    async findMine(user: AuthUser, pagination: CursorPageDto) {
      this.assertPhotographer(user);
  
      const rows = await this.prisma.photographyService.findMany({
        where: {
          ownerId: user.id,
          deletedAt: null,
        },
        include: SERVICE_INCLUDE,
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        take: pagination.limit + 1,
        ...(pagination.cursor
          ? {
              cursor: { id: pagination.cursor },
              skip: 1,
            }
          : {}),
      });
  
      return this.page(rows, pagination.limit);
    }
  
    // ==========================================================
    // PUBLIC SERVICE DISCOVERY
    // ==========================================================
  
    async discover(
      pagination: CursorPageDto,
      category?: string,
      location?: string,
    ) {
      const where: Prisma.PhotographyServiceWhereInput = {
        status: PhotographyServiceStatus.PUBLISHED,
        deletedAt: null,
        owner: {
          status: 'ACTIVE',
          deletedAt: null,
        },
        packages: {
          some: {
            isActive: true,
          },
        },
      };
  
      if (category?.trim()) {
        where.category = category.trim().toUpperCase();
      }
  
      if (location?.trim()) {
        where.location = {
          contains: location.trim(),
          mode: 'insensitive',
        };
      }
  
      const rows = await this.prisma.photographyService.findMany({
        where,
        include: {
          packages: {
            where: { isActive: true },
            orderBy: { priceKes: 'asc' },
          },
          owner: {
            select: {
              id: true,
              handle: true,
              displayName: true,
              verified: true,
              location: true,
              avatarAssetId: true,
            },
          },
        },
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        take: pagination.limit + 1,
        ...(pagination.cursor
          ? {
              cursor: { id: pagination.cursor },
              skip: 1,
            }
          : {}),
      });
  
      return this.page(rows, pagination.limit);
    }

    // ==========================================================
// PUBLIC PHOTOGRAPHER SERVICES
// ==========================================================

async findByCreator(handle: string) {
  const normalizedHandle = handle.trim().replace(/^@/, '');

  if (!normalizedHandle) {
    throw new BadRequestException('Photographer handle is required.');
  }

  return this.prisma.photographyService.findMany({
    where: {
      status: PhotographyServiceStatus.PUBLISHED,
      deletedAt: null,

      owner: {
        handle: {
          equals: normalizedHandle,
          mode: 'insensitive',
        },
        status: 'ACTIVE',
        deletedAt: null,
      },

      packages: {
        some: {
          isActive: true,
        },
      },
    },

    include: {
      packages: {
        where: {
          isActive: true,
        },
        orderBy: {
          priceKes: 'asc',
        },
      },

      owner: {
        select: {
          id: true,
          handle: true,
          displayName: true,
          verified: true,
          location: true,
          avatarAssetId: true,
        },
      },

      _count: {
        select: {
          bookings: true,
        },
      },
    },

    orderBy: [
      { createdAt: 'desc' },
      { id: 'desc' },
    ],
  });
}
  
    // ==========================================================
    // PUBLIC SERVICE DETAILS
    // ==========================================================
  
    async findPublicById(id: string) {
      const service = await this.prisma.photographyService.findFirst({
        where: {
          id,
          status: PhotographyServiceStatus.PUBLISHED,
          deletedAt: null,
          owner: {
            status: 'ACTIVE',
            deletedAt: null,
          },
          packages: {
            some: { isActive: true },
          },
        },
        include: {
          packages: {
            where: { isActive: true },
            orderBy: { priceKes: 'asc' },
          },
          owner: {
            select: {
              id: true,
              handle: true,
              displayName: true,
              bio: true,
              location: true,
              verified: true,
              avatarAssetId: true,
            },
          },
        },
      });
  
      if (!service) {
        throw new NotFoundException('Photography service not found.');
      }
  
      return service;
    }
  
    // ==========================================================
    // UPDATE SERVICE
    // ==========================================================
  
    async update(
      user: AuthUser,
      id: string,
      dto: UpdatePhotographyServiceDto,
    ) {
      this.assertPhotographer(user);
  
      await this.findOwnedService(user.id, id);
  
      const data: Prisma.PhotographyServiceUpdateInput = {};
  
      if (dto.title !== undefined) {
        data.title = dto.title.trim();
      }
  
      if (dto.description !== undefined) {
        data.description = dto.description.trim();
      }
  
      if (dto.category !== undefined) {
        data.category = dto.category.trim().toUpperCase();
      }
  
      if (dto.location !== undefined) {
        data.location = dto.location.trim() || null;
      }
  
      return this.prisma.photographyService.update({
        where: { id },
        data,
        include: SERVICE_INCLUDE,
      });
    }
  
    // ==========================================================
    // PUBLISH SERVICE
    // ==========================================================
  
    async publish(user: AuthUser, id: string) {
      this.assertPhotographer(user);
  
      const service = await this.findOwnedService(user.id, id);
  
      const activePackages = await this.prisma.photographyServicePackage.count({
        where: {
          serviceId: service.id,
          isActive: true,
        },
      });
  
      if (activePackages === 0) {
        throw new BadRequestException(
          'Add at least one active package before publishing your service.',
        );
      }
  
      return this.prisma.photographyService.update({
        where: { id },
        data: {
          status: PhotographyServiceStatus.PUBLISHED,
        },
        include: SERVICE_INCLUDE,
      });
    }
  
    // ==========================================================
    // ARCHIVE SERVICE
    // ==========================================================
  
    async archive(user: AuthUser, id: string) {
      this.assertPhotographer(user);
  
      await this.findOwnedService(user.id, id);
  
      return this.prisma.photographyService.update({
        where: { id },
        data: {
          status: PhotographyServiceStatus.ARCHIVED,
        },
      });
    }
  
    // ==========================================================
    // CREATE PACKAGE
    // ==========================================================
  
    async createPackage(
      user: AuthUser,
      serviceId: string,
      dto: CreateServicePackageDto,
    ) {
      this.assertPhotographer(user);
  
      await this.findOwnedService(user.id, serviceId);
  
      this.validateDeposit(dto.priceKes, dto.depositKes);
  
      return this.prisma.photographyServicePackage.create({
        data: {
          serviceId,
          name: dto.name.trim(),
          description: dto.description?.trim(),
          priceKes: dto.priceKes,
          depositKes: dto.depositKes ?? 0,
          durationMinutes: dto.durationMinutes,
          maxEditedPhotos: dto.maxEditedPhotos ?? 0,
          includesTravel: dto.includesTravel ?? false,
          deliverables: dto.deliverables ?? [],
        },
      });
    }
  
    // ==========================================================
    // UPDATE PACKAGE
    // ==========================================================
  
    async updatePackage(
      user: AuthUser,
      serviceId: string,
      packageId: string,
      dto: UpdateServicePackageDto,
    ) {
      this.assertPhotographer(user);
  
      await this.findOwnedService(user.id, serviceId);
  
      const existing = await this.prisma.photographyServicePackage.findFirst({
        where: {
          id: packageId,
          serviceId,
        },
      });
  
      if (!existing) {
        throw new NotFoundException('Service package not found.');
      }
  
      const price = dto.priceKes ?? existing.priceKes;
      const deposit = dto.depositKes ?? existing.depositKes;
  
      this.validateDeposit(price, deposit);
  
      const data: Prisma.PhotographyServicePackageUpdateInput = {};
  
      if (dto.name !== undefined) data.name = dto.name.trim();
  
      if (dto.description !== undefined) {
        data.description = dto.description?.trim() || null;
      }
  
      if (dto.priceKes !== undefined) data.priceKes = dto.priceKes;
  
      if (dto.depositKes !== undefined) data.depositKes = dto.depositKes;
  
      if (dto.durationMinutes !== undefined) {
        data.durationMinutes = dto.durationMinutes;
      }
  
      if (dto.maxEditedPhotos !== undefined) {
        data.maxEditedPhotos = dto.maxEditedPhotos;
      }
  
      if (dto.includesTravel !== undefined) {
        data.includesTravel = dto.includesTravel;
      }
  
      if (dto.deliverables !== undefined) {
        data.deliverables = dto.deliverables;
      }
  
      if (dto.isActive !== undefined) {
        data.isActive = dto.isActive;
      }
  
      return this.prisma.photographyServicePackage.update({
        where: { id: packageId },
        data,
      });
    }
  
    // ==========================================================
    // DEACTIVATE PACKAGE
    // ==========================================================
  
    async deactivatePackage(
      user: AuthUser,
      serviceId: string,
      packageId: string,
    ) {
      this.assertPhotographer(user);
  
      await this.findOwnedService(user.id, serviceId);
  
      const result = await this.prisma.photographyServicePackage.updateMany({
        where: {
          id: packageId,
          serviceId,
        },
        data: {
          isActive: false,
        },
      });
  
      if (result.count === 0) {
        throw new NotFoundException('Service package not found.');
      }
  
      return {
        message: 'Service package deactivated successfully.',
      };
    }
  
    // ==========================================================
    // INTERNAL HELPERS
    // ==========================================================
  
    private async findOwnedService(ownerId: string, serviceId: string) {
      const service = await this.prisma.photographyService.findFirst({
        where: {
          id: serviceId,
          ownerId,
          deletedAt: null,
        },
      });
  
      if (!service) {
        throw new NotFoundException('Photography service not found.');
      }
  
      return service;
    }
  
    private assertPhotographer(user: AuthUser) {
      if (user.role !== Role.PHOTOGRAPHER) {
        throw new ForbiddenException(
          'Only photographers can manage photography services.',
        );
      }
    }
  
    private validateDeposit(priceKes: number, depositKes?: number | null) {
      if (
        depositKes !== undefined &&
        depositKes !== null &&
        depositKes > priceKes
      ) {
        throw new BadRequestException(
          'The deposit cannot exceed the package price.',
        );
      }
    }
  
    private page<T extends { id: string }>(rows: T[], limit: number) {
      const hasMore = rows.length > limit;
      const items = hasMore ? rows.slice(0, limit) : rows;
  
      return {
        items,
        nextCursor: hasMore ? items[items.length - 1].id : null,
      };
    }
  }