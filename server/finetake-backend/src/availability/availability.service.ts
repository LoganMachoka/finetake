import {
    BadRequestException,
    Injectable,
    NotFoundException,
  } from '@nestjs/common';
  import { Prisma, Role } from '@prisma/client';
  
  import { PrismaService } from '../prisma/prisma.service';
  import { AuthUser } from '../common/types';
  import { CreateAvailabilityRuleDto } from './dto/create-availability-rule.dto';
  import { CreateAvailabilityExceptionDto } from './dto/create-availability-exception.dto';
  import { AvailabilityQueryDto } from './dto/availability-query.dto';
  
  @Injectable()
  export class AvailabilityService {
    constructor(private readonly prisma: PrismaService) {}
  
    private ensurePhotographer(user: AuthUser): void {
      if (user.role !== Role.PHOTOGRAPHER) {
        throw new NotFoundException('Photographer not found.');
      }
    }
  
    private validateRule(dto: CreateAvailabilityRuleDto): void {
      if (dto.startMinute >= dto.endMinute) {
        throw new BadRequestException(
          'The availability end time must be after the start time.',
        );
      }
    }
  
    private validateException(dto: CreateAvailabilityExceptionDto): {
      startAt: Date;
      endAt: Date;
    } {
      const startAt = new Date(dto.startAt);
      const endAt = new Date(dto.endAt);
  
      if (
        Number.isNaN(startAt.getTime()) ||
        Number.isNaN(endAt.getTime()) ||
        endAt <= startAt
      ) {
        throw new BadRequestException(
          'The exception end time must be after its start time.',
        );
      }
  
      return { startAt, endAt };
    }
  
    async listRules(user: AuthUser) {
      this.ensurePhotographer(user);
  
      return this.prisma.photographerAvailabilityRule.findMany({
        where: { ownerId: user.id },
        orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
      });
    }
  
    async createRule(user: AuthUser, dto: CreateAvailabilityRuleDto) {
      this.ensurePhotographer(user);
      this.validateRule(dto);
      if (dto.isActive !== false) {
        const overlapping = await this.prisma.photographerAvailabilityRule.findFirst({
          where: {
            ownerId: user.id,
            dayOfWeek: dto.dayOfWeek,
            isActive: true,
            startMinute: { lt: dto.endMinute },
            endMinute: { gt: dto.startMinute },
          },
          select: { id: true },
        });
      
        if (overlapping) {
          throw new BadRequestException(
            'This availability period overlaps an existing active period.',
          );
        }
      }
  
      return this.prisma.photographerAvailabilityRule.create({
        data: {
          ownerId: user.id,
          dayOfWeek: dto.dayOfWeek,
          startMinute: dto.startMinute,
          endMinute: dto.endMinute,
          isActive: dto.isActive ?? true,
        },
      });
    }
  
    async deleteRule(user: AuthUser, ruleId: string) {
      this.ensurePhotographer(user);
  
      const result = await this.prisma.photographerAvailabilityRule.deleteMany({
        where: {
          id: ruleId,
          ownerId: user.id,
        },
      });
  
      if (result.count === 0) {
        throw new NotFoundException('Availability rule not found.');
      }
  
      return { message: 'Availability rule deleted successfully.' };
    }
  
    async listExceptions(user: AuthUser) {
      this.ensurePhotographer(user);
  
      return this.prisma.photographerAvailabilityException.findMany({
        where: { ownerId: user.id },
        orderBy: { startAt: 'asc' },
        take: 200,
      });
    }
  
    async createException(
      user: AuthUser,
      dto: CreateAvailabilityExceptionDto,
    ) {
      this.ensurePhotographer(user);
      const { startAt, endAt } = this.validateException(dto);
      const overlapping = await this.prisma.photographerAvailabilityException.findFirst({
        where: {
          ownerId: user.id,
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
        select: { id: true },
      });
      
      if (overlapping) {
        throw new BadRequestException(
          'This exception overlaps an existing availability exception. Update or delete the existing exception first.',
        );
      }
  
      return this.prisma.photographerAvailabilityException.create({
        data: {
          ownerId: user.id,
          startAt,
          endAt,
          isAvailable: dto.isAvailable,
          reason: dto.reason?.trim() || null,
        },
      });
    }
  
    async deleteException(user: AuthUser, exceptionId: string) {
      this.ensurePhotographer(user);
  
      const result =
        await this.prisma.photographerAvailabilityException.deleteMany({
          where: {
            id: exceptionId,
            ownerId: user.id,
          },
        });
  
      if (result.count === 0) {
        throw new NotFoundException('Availability exception not found.');
      }
  
      return { message: 'Availability exception deleted successfully.' };
    }
  
    async getPublicAvailability(
      serviceId: string,
      query: AvailabilityQueryDto,
    ) {
      const from = new Date(query.from);
      const to = new Date(query.to);
  
      if (
        Number.isNaN(from.getTime()) ||
        Number.isNaN(to.getTime()) ||
        to <= from
      ) {
        throw new BadRequestException('Invalid availability date range.');
      }
  
      const maxRange = 90 * 24 * 60 * 60 * 1000;
  
      if (to.getTime() - from.getTime() > maxRange) {
        throw new BadRequestException(
          'Availability can only be viewed for a maximum of 90 days.',
        );
      }
  
      const service = await this.prisma.photographyService.findFirst({
        where: {
          id: serviceId,
          status: 'PUBLISHED',
          deletedAt: null,
          owner: {
            status: 'ACTIVE',
            deletedAt: null,
          },
        },
        select: {
          id: true,
          ownerId: true,
        },
      });
  
      if (!service) {
        throw new NotFoundException('Photography service not found.');
      }
  
      const [rules, exceptions] = await Promise.all([
        this.prisma.photographerAvailabilityRule.findMany({
          where: {
            ownerId: service.ownerId,
            isActive: true,
          },
          orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
          select: {
            dayOfWeek: true,
            startMinute: true,
            endMinute: true,
          },
        }),
        this.prisma.photographerAvailabilityException.findMany({
          where: {
            ownerId: service.ownerId,
            startAt: { lt: to },
            endAt: { gt: from },
          },
          orderBy: { startAt: 'asc' },
          select: {
            startAt: true,
            endAt: true,
            isAvailable: true,
            reason: true,
          },
        }),
      ]);
  
      return {
        serviceId: service.id,
        timezone: 'Africa/Nairobi',
        range: {
          from: query.from,
          to: query.to,
        },
        weeklyRules: rules,
        exceptions,
      };
    }
  }