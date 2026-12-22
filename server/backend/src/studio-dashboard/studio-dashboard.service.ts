import {
    ForbiddenException,
    Injectable,
  } from '@nestjs/common';
  import {
    PostType,
    Role,
    UserStatus,
  } from '@prisma/client';
  import { PrismaService } from '../prisma/prisma.service';
  import { CursorPaginationDto } from '../photographer-dashboard/dto/cursor-pagination.dto';
  
  const RECENT_LIMIT = 5;
  
  @Injectable()
  export class StudioDashboardService {
    constructor(
      private readonly prisma: PrismaService,
    ) {}
  
    async getOverview(studioId: string) {
      const [
        profile,
        postsCount,
        followersCount,
        followingCount,
        galleriesCount,
        recentPosts,
      ] = await this.prisma.$transaction([
        this.prisma.user.findFirst({
          where: {
            id: studioId,
            role: Role.STUDIO,
            status: UserStatus.ACTIVE,
            deletedAt: null,
          },
          select: {
            id: true,
            handle: true,
            displayName: true,
            email: true,
            bio: true,
            location: true,
            verified: true,
            createdAt: true,
          },
        }),
  
        this.prisma.post.count({
          where: {
            authorId: studioId,
            type: PostType.STUDIO,
            deletedAt: null,
          },
        }),
  
        this.prisma.follow.count({
          where: { followingId: studioId },
        }),
  
        this.prisma.follow.count({
          where: { followerId: studioId },
        }),
  
        this.prisma.gallery.count({
          where: { ownerId: studioId },
        }),
  
        this.prisma.post.findMany({
          where: {
            authorId: studioId,
            type: PostType.STUDIO,
            deletedAt: null,
          },
          orderBy: [
            { createdAt: 'desc' },
            { id: 'desc' },
          ],
          take: RECENT_LIMIT,
          select: {
            id: true,
            caption: true,
            location: true,
            type: true,
            cta: true,
            galleryId: true,
            createdAt: true,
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
        }),
      ]);
  
      if (!profile) {
        throw new ForbiddenException(
          'Your studio account is inactive or unavailable.',
        );
      }
  
      return {
        profile,
        statistics: {
          posts: postsCount,
          followers: followersCount,
          following: followingCount,
          galleries: galleriesCount,
        },
        recentPosts,
        generatedAt: new Date().toISOString(),
      };
    }
  
    async getPosts(
      studioId: string,
      query: CursorPaginationDto,
    ) {
      const limit = Math.min(
        Math.max(Number(query.limit) || 20, 1),
        50,
      );
  
      const rows = await this.prisma.post.findMany({
        where: {
          authorId: studioId,
          type: PostType.STUDIO,
          deletedAt: null,
        },
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        ...(query.cursor
          ? {
              cursor: { id: query.cursor },
              skip: 1,
            }
          : {}),
        take: limit + 1,
        select: {
          id: true,
          caption: true,
          location: true,
          type: true,
          cta: true,
          galleryId: true,
          createdAt: true,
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
  
    async getGalleries(
      studioId: string,
      query: CursorPaginationDto,
    ) {
      const limit = Math.min(
        Math.max(Number(query.limit) || 20, 1),
        50,
      );
  
      const rows = await this.prisma.gallery.findMany({
        where: {
          ownerId: studioId,
        },
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        ...(query.cursor
          ? {
              cursor: { id: query.cursor },
              skip: 1,
            }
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
          _count: {
            select: {
              photos: true,
            },
          },
        },
      });
  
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