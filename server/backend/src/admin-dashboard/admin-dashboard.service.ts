
import {
    ForbiddenException,
    Injectable,
  } from '@nestjs/common';
  import {
    PaymentStatus,
    Role,
    UserStatus,
  } from '@prisma/client';
  import { PrismaService } from '../prisma/prisma.service';
  import { CursorPaginationDto } from '../photographer-dashboard/dto/cursor-pagination.dto';
  
  @Injectable()
  export class AdminDashboardService {
    constructor(
      private readonly prisma: PrismaService,
    ) {}
  
    private getPagination(query: CursorPaginationDto) {
      return Math.min(
        Math.max(Number(query.limit) || 20, 1),
        50,
      );
    }
  
    private async getAdmin(adminId: string) {
      const admin = await this.prisma.user.findFirst({
        where: {
          id: adminId,
          role: Role.SUPER_ADMIN,
          status: UserStatus.ACTIVE,
          deletedAt: null,
        },
        select: { id: true },
      });
  
      if (!admin) {
        throw new ForbiddenException(
          'Your administrator account is inactive or unavailable.',
        );
      }
    }
  
    async getOverview(adminId: string) {
      await this.getAdmin(adminId);
  
      const [
        totalUsers,
        activeUsers,
        suspendedUsers,
        totalPosts,
        totalGalleries,
        totalPhotos,
        totalPayments,
        successfulPayments,
        successfulPaymentTotals,
        auditLogs,
      ] = await this.prisma.$transaction([
        this.prisma.user.count({
          where: { deletedAt: null },
        }),
        this.prisma.user.count({
          where: {
            status: UserStatus.ACTIVE,
            deletedAt: null,
          },
        }),
        this.prisma.user.count({
          where: {
            status: UserStatus.SUSPENDED,
            deletedAt: null,
          },
        }),
        this.prisma.post.count({
          where: { deletedAt: null },
        }),
        this.prisma.gallery.count(),
        this.prisma.photo.count(),
        this.prisma.payment.count(),
        this.prisma.payment.count({
          where: { status: PaymentStatus.SUCCESS },
        }),
        this.prisma.payment.aggregate({
          where: { status: PaymentStatus.SUCCESS },
          _sum: {
            amountKes: true,
            platformFeeKes: true,
            creatorEarningKes: true,
          },
        }),
        this.prisma.auditLog.count(),
      ]);
  
      return {
        statistics: {
          users: {
            total: totalUsers,
            active: activeUsers,
            suspended: suspendedUsers,
          },
          content: {
            posts: totalPosts,
            galleries: totalGalleries,
            photos: totalPhotos,
          },
          payments: {
            total: totalPayments,
            successful: successfulPayments,
            successfulAmountKes:
              successfulPaymentTotals._sum.amountKes ?? 0,
            platformFeesKes:
              successfulPaymentTotals._sum.platformFeeKes ?? 0,
            creatorEarningsKes:
              successfulPaymentTotals._sum.creatorEarningKes ?? 0,
          },
          auditLogs: auditLogs,
        },
        generatedAt: new Date().toISOString(),
      };
    }
  
    async getUsers(
      adminId: string,
      query: CursorPaginationDto,
    ) {
      await this.getAdmin(adminId);
      const limit = this.getPagination(query);
  
      const rows = await this.prisma.user.findMany({
        where: { deletedAt: null },
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        ...(query.cursor
          ? { cursor: { id: query.cursor }, skip: 1 }
          : {}),
        take: limit + 1,
        select: {
          id: true,
          handle: true,
          displayName: true,
          email: true,
          role: true,
          status: true,
          verified: true,
          location: true,
          createdAt: true,
        },
      });
  
      return this.paginate(rows, limit);
    }
  
    async getPosts(
      adminId: string,
      query: CursorPaginationDto,
    ) {
      await this.getAdmin(adminId);
      const limit = this.getPagination(query);
  
      const rows = await this.prisma.post.findMany({
        where: { deletedAt: null },
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        ...(query.cursor
          ? { cursor: { id: query.cursor }, skip: 1 }
          : {}),
        take: limit + 1,
        select: {
          id: true,
          authorId: true,
          type: true,
          caption: true,
          location: true,
          createdAt: true,
          author: {
            select: {
              id: true,
              handle: true,
              displayName: true,
              role: true,
            },
          },
          _count: {
            select: {
              likes: true,
              comments: {
                where: { deletedAt: null },
              },
              saves: true,
            },
          },
        },
      });
  
      return this.paginate(rows, limit);
    }
  
    async getPayments(
      adminId: string,
      query: CursorPaginationDto,
    ) {
      await this.getAdmin(adminId);
      const limit = this.getPagination(query);
  
      const rows = await this.prisma.payment.findMany({
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        ...(query.cursor
          ? { cursor: { id: query.cursor }, skip: 1 }
          : {}),
        take: limit + 1,
        select: {
          id: true,
          amountKes: true,
          platformFeeKes: true,
          creatorEarningKes: true,
          status: true,
          createdAt: true,
          completedAt: true,
          user: {
            select: {
              id: true,
              handle: true,
              displayName: true,
            },
          },
        },
      });
  
      return this.paginate(rows, limit);
    }
  
    async getAuditLogs(
      adminId: string,
      query: CursorPaginationDto,
    ) {
      await this.getAdmin(adminId);
      const limit = this.getPagination(query);
  
      const rows = await this.prisma.auditLog.findMany({
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        ...(query.cursor
          ? { cursor: { id: query.cursor }, skip: 1 }
          : {}),
        take: limit + 1,
        select: {
          id: true,
          createdAt: true,
        },
      });
  
      return this.paginate(rows, limit);
    }
  
    private paginate<T extends { id: string }>(
      rows: T[],
      limit: number,
    ) {
      const hasMore = rows.length > limit;
      const data = rows.slice(0, limit);
  
      return {
        data,
        nextCursor: hasMore
          ? data[data.length - 1].id
          : null,
        hasMore,
      };
    }
  }
  