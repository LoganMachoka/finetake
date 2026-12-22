
import { Injectable } from '@nestjs/common';
import {
  PaymentStatus,
  PhotoStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CursorPaginationDto } from './dto/cursor-pagination.dto';

const RECENT_ITEMS_LIMIT = 5;

@Injectable()
export class PhotographerDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(photographerId: string) {
    const ownerFilter = {
      photo: {
        gallery: {
          ownerId: photographerId,
        },
      },
    } as const;

    const [
      profile,
      postsCount,
      followersCount,
      followingCount,
      galleriesCount,
      publishedGalleriesCount,
      activePhotosCount,
      processingPhotosCount,
      hiddenPhotosCount,
      successfulPaymentsCount,
      earnings,
      recentPosts,
      recentPayments,
    ] = await this.prisma.$transaction([
      this.prisma.user.findUniqueOrThrow({
        where: {
          id: photographerId,
          role: 'PHOTOGRAPHER',
          status: 'ACTIVE',
          deletedAt: null,
        },
        select: {
          id: true,
          handle: true,
          displayName: true,
          email: true,
          location: true,
          bio: true,
          verified: true,
          createdAt: true,
        },
      }),

      this.prisma.post.count({
        where: {
          authorId: photographerId,
          deletedAt: null,
        },
      }),

      this.prisma.follow.count({
        where: { followingId: photographerId },
      }),

      this.prisma.follow.count({
        where: { followerId: photographerId },
      }),

      this.prisma.gallery.count({
        where: { ownerId: photographerId },
      }),

      this.prisma.gallery.count({
        where: {
          ownerId: photographerId,
          isPublished: true,
        },
      }),

      this.prisma.photo.count({
        where: {
          gallery: { ownerId: photographerId },
          status: PhotoStatus.ACTIVE,
        },
      }),

      this.prisma.photo.count({
        where: {
          gallery: { ownerId: photographerId },
          status: PhotoStatus.PROCESSING,
        },
      }),

      this.prisma.photo.count({
        where: {
          gallery: { ownerId: photographerId },
          status: PhotoStatus.HIDDEN,
        },
      }),

      this.prisma.payment.count({
        where: {
          ...ownerFilter,
          status: PaymentStatus.SUCCESS,
        },
      }),

      this.prisma.payment.aggregate({
        where: {
          ...ownerFilter,
          status: PaymentStatus.SUCCESS,
        },
        _sum: {
          amountKes: true,
          platformFeeKes: true,
          creatorEarningKes: true,
        },
      }),

      this.prisma.post.findMany({
        where: {
          authorId: photographerId,
          deletedAt: null,
        },
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        take: RECENT_ITEMS_LIMIT,
        select: {
          id: true,
          type: true,
          caption: true,
          location: true,
          createdAt: true,
          likeCount: true,
          commentCount: true,
          _count: {
            select: {
              saves: true,
            },
          },
        },
      }),

      this.prisma.payment.findMany({
        where: ownerFilter,
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        take: RECENT_ITEMS_LIMIT,
        select: {
          id: true,
          amountKes: true,
          platformFeeKes: true,
          creatorEarningKes: true,
          status: true,
          mpesaReceipt: true,
          createdAt: true,
          completedAt: true,
          photo: {
            select: {
              id: true,
              gallery: {
                select: {
                  id: true,
                  title: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return {
      profile,
      statistics: {
        posts: postsCount,
        followers: followersCount,
        following: followingCount,
        galleries: galleriesCount,
        publishedGalleries: publishedGalleriesCount,
        photos: {
          active: activePhotosCount,
          processing: processingPhotosCount,
          hidden: hiddenPhotosCount,
        },
        sales: {
          successfulPayments: successfulPaymentsCount,
          grossKes: earnings._sum.amountKes ?? 0,
          platformFeesKes: earnings._sum.platformFeeKes ?? 0,
          creatorEarningsKes: earnings._sum.creatorEarningKes ?? 0,
        },
      },
      recentPosts,
      recentTransactions: recentPayments,
      generatedAt: new Date().toISOString(),
    };
  }

  async getGalleries(
    photographerId: string,
    query: CursorPaginationDto,
  ) {
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 50);
  
    const rows = await this.prisma.gallery.findMany({
      where: { ownerId: photographerId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(query.cursor
        ? { cursor: { id: query.cursor }, skip: 1 }
        : {}),
      take: limit + 1,
      select: {
        id: true,
        title: true,
        description: true,
        location: true,
        eventDate: true,
        priceKes: true,
        isPublished: true,
        createdAt: true,
        _count: { select: { photos: true, posts: true } },
      },
    });
  
    const hasMore = rows.length > limit;
    const data = rows.slice(0, limit);
  
    return {
      data,
      nextCursor: hasMore ? data[data.length - 1].id : null,
      hasMore,
    };
  }

  async getPhotos(
    photographerId: string,
    query: CursorPaginationDto,
  ) {
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 50);
  
    const rows = await this.prisma.photo.findMany({
      where: {
        gallery: { ownerId: photographerId },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(query.cursor
        ? { cursor: { id: query.cursor }, skip: 1 }
        : {}),
      take: limit + 1,
      select: {
        id: true,
        galleryId: true,
        priceKes: true,
        status: true,
        sortOrder: true,
        createdAt: true,
        gallery: {
          select: {
            id: true,
            title: true,
            isPublished: true,
          },
        },
        _count: { select: { purchases: true } },
      },
    });
  
    const hasMore = rows.length > limit;
    const data = rows.slice(0, limit);
  
    return {
      data,
      nextCursor: hasMore ? data[data.length - 1].id : null,
      hasMore,
    };
  }

  async getPosts(
    photographerId: string,
    query: CursorPaginationDto,
  ) {
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 50);
  
    const rows = await this.prisma.post.findMany({
      where: {
        authorId: photographerId,
        deletedAt: null,
        type: 'PHOTOGRAPHER',
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(query.cursor
        ? { cursor: { id: query.cursor }, skip: 1 }
        : {}),
      take: limit + 1,
      select: {
        id: true,
        caption: true,
        location: true,
        cta: true,
        galleryId: true,
        createdAt: true,
        likeCount: true,
        commentCount: true,
        gallery: {
          select: { id: true, title: true },
        },
        _count: {
          select: { saves: true },
        },
      },
    });
  
    const hasMore = rows.length > limit;
    const data = rows.slice(0, limit);
  
    return {
      data,
      nextCursor: hasMore ? data[data.length - 1].id : null,
      hasMore,
    };
  }

  async getTransactions(
    photographerId: string,
    query: CursorPaginationDto,
  ) {
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 50);
  
    const where = {
      photo: {
        gallery: { ownerId: photographerId },
      },
    };
  
    const rows = await this.prisma.payment.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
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
        mpesaReceipt: true,
        createdAt: true,
        completedAt: true,
        photo: {
          select: {
            id: true,
            gallery: {
              select: {
                id: true,
                title: true,
              },
            },
          },
        },
      },
    });
  
    const hasMore = rows.length > limit;
    const data = rows.slice(0, limit);
  
    return {
      data,
      nextCursor: hasMore ? data[data.length - 1].id : null,
      hasMore,
    };
  }

  
}
