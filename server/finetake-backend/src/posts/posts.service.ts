
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PostCta, PostType, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

import {
  CreateCommentDto,
  CreatePostDto,
  UpdateCommentDto,
  UpdatePostDto,
} from './dto/posts.dto';
import {
  FinetakeCloudinaryService,
  FinetakeUploadResult,
  FinetakeUploadType,
} from 'src/shared/cloudinary/cloudinary.service';
import { NotificationEventsService } from '../notifications/events/notification-event.service';
import { NotificationEvent } from '../notifications/events/notification-event.interface';
import { NotificationEventType } from '../notifications/events/notification-event.type';

// -----------------------------------------------------------------------------
// Prisma selects / types
// -----------------------------------------------------------------------------

const AUTHOR_SELECT = {
  id: true,
  handle: true,
  displayName: true,
  role: true,
  verified: true,
  avatarAsset: { select: { storageKey: true } },
} satisfies Prisma.UserSelect;

const POST_INCLUDE = {
  author: { select: AUTHOR_SELECT },
  media: {
    orderBy: { position: 'asc' as const },
    include: {
      asset: {
        select: { storageKey: true, width: true, height: true },
      },
    },
  },
  gallery: {
    select: {
      id: true,
      title: true,
      _count: { select: { photos: true } },
    },
  },
  _count: {
    select: {
      likes: true,
      comments: { where: { deletedAt: null } },
    },
  },
} satisfies Prisma.PostInclude;

type PostWithRelations = Prisma.PostGetPayload<{
  include: typeof POST_INCLUDE;
}>;

type AuthorRow = Prisma.UserGetPayload<{
  select: typeof AUTHOR_SELECT;
}>;

type CommentRow = Prisma.CommentGetPayload<{
  include: { author: { select: typeof AUTHOR_SELECT } };
}>;

type DecodedCursor = {
  createdAt: Date;
  id: string;
  likeCount?: number;
};

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

const ACTIVE_AUTHOR = {
  status: 'ACTIVE',
  deletedAt: null,
} as const;

const MAX_IMAGES_PER_POST = 10;
const UPLOAD_CONCURRENCY = 3;
const MAX_CURSOR_LENGTH = 2048;

const MIME_BY_FORMAT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

@Injectable()
export class PostsService {
  private readonly logger = new Logger(PostsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: FinetakeCloudinaryService,
    private readonly notifications: NotificationEventsService,
  ) {}

  // ---------------------------------------------------------------------------
  // Feed
  // ---------------------------------------------------------------------------

  async feed(
    userId: string | undefined,
    query: {
      section?: string;
      cursor?: string;
      limit?: number | string;
      q?: string;
      author?: string;
    },
  ) {
    const limit = this.clampLimit(query.limit);
    const section = (query.section || 'FOR_YOU').toUpperCase();

    const where: Prisma.PostWhereInput = {
      deletedAt: null,
      author: ACTIVE_AUTHOR,
    };

    const and: Prisma.PostWhereInput[] = [];

    const authorHandle = query.author?.trim();

    if (authorHandle) {
      and.push({
        author: {
          handle: {
            equals: authorHandle,
            mode: 'insensitive',
          },
        },
      });
    }

    const search = query.q?.trim();

    if (search) {
      and.push({
        OR: [
          { caption: { contains: search, mode: 'insensitive' } },
          { location: { contains: search, mode: 'insensitive' } },
          {
            author: {
              displayName: {
                contains: search,
                mode: 'insensitive',
              },
            },
          },
          {
            author: {
              handle: {
                contains: search,
                mode: 'insensitive',
              },
            },
          },
        ],
      });
    }

    switch (section) {
      case 'FOLLOWING':
        if (!userId) {
          throw new ForbiddenException(
            'Sign in to view posts from accounts you follow.',
          );
        }

        where.author = {
          is: {
            ...ACTIVE_AUTHOR,
            followers: { some: { followerId: userId } },
          },
        };
        break;

      case 'PHOTOGRAPHERS':
        where.author = {
          is: { role: Role.PHOTOGRAPHER, ...ACTIVE_AUTHOR },
        };
        break;

      case 'EDITORS':
        where.author = {
          is: { role: Role.EDITOR, ...ACTIVE_AUTHOR },
        };
        break;

      case 'STUDIOS':
        where.author = {
          is: { role: Role.STUDIO, ...ACTIVE_AUTHOR },
        };
        break;

      case 'POPULAR':
      case 'FOR_YOU':
        break;

      default:
        throw new BadRequestException('Invalid feed section.');
    }

    const popular = section === 'POPULAR';

    if (query.cursor) {
      const cursor = this.decodeCursor(query.cursor);

      if (popular) {
        if (cursor.likeCount === undefined) {
          throw new BadRequestException('Invalid cursor.');
        }

        and.push({
          OR: [
            { likeCount: { lt: cursor.likeCount } },
            {
              likeCount: cursor.likeCount,
              createdAt: { lt: cursor.createdAt },
            },
            {
              likeCount: cursor.likeCount,
              createdAt: cursor.createdAt,
              id: { lt: cursor.id },
            },
          ],
        });
      } else {
        and.push({
          OR: [
            { createdAt: { lt: cursor.createdAt } },
            {
              createdAt: cursor.createdAt,
              id: { lt: cursor.id },
            },
          ],
        });
      }
    }

    if (and.length > 0) {
      where.AND = and;
    }

    const orderBy: Prisma.PostOrderByWithRelationInput[] = popular
      ? [
          { likeCount: 'desc' },
          { createdAt: 'desc' },
          { id: 'desc' },
        ]
      : [{ createdAt: 'desc' }, { id: 'desc' }];

    const posts = await this.prisma.post.findMany({
      where,
      include: POST_INCLUDE,
      orderBy,
      take: limit + 1,
    });

    const hasMore = posts.length > limit;
    const page = hasMore ? posts.slice(0, limit) : posts;

    const { likedIds, savedIds } = await this.viewerState(
      userId,
      page.map((post) => post.id),
    );

    const last = page[page.length - 1];

    return {
      items: page.map((post) =>
        this.serializePost(
          post,
          likedIds.has(post.id),
          savedIds.has(post.id),
        ),
      ),
      nextCursor:
        hasMore && last
          ? this.encodeCursor(
              last.createdAt,
              last.id,
              popular ? last.likeCount : undefined,
            )
          : null,
      hasMore,
    };
  }

  async get(postId: string, userId?: string) {
    const post = await this.prisma.post.findFirst({
      where: {
        id: postId,
        deletedAt: null,
        author: ACTIVE_AUTHOR,
      },
      include: POST_INCLUDE,
    });

    if (!post) {
      throw new NotFoundException('Post not found.');
    }

    const { likedIds, savedIds } = await this.viewerState(userId, [postId]);

    return this.serializePost(
      post,
      likedIds.has(postId),
      savedIds.has(postId),
    );
  }

  // ---------------------------------------------------------------------------
  // Create / delete
  // ---------------------------------------------------------------------------

  async create(
    userId: string,
    dto: CreatePostDto,
    files: Express.Multer.File[] = [],
  ) {
    const caption = dto.caption?.trim();

    if (!caption) {
      throw new BadRequestException('Post caption is required.');
    }

    if (caption.length > 2200) {
      throw new BadRequestException(
        'Post caption cannot exceed 2200 characters.',
      );
    }

    if (files.length > MAX_IMAGES_PER_POST) {
      throw new BadRequestException(
        `A post can contain a maximum of ${MAX_IMAGES_PER_POST} images.`,
      );
    }

    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: { id: true, role: true },
    });

    if (!user) {
      throw new ForbiddenException('Your account is not active.');
    }

    const cta = dto.cta ?? PostCta.NONE;

    const ctaNeedsGallery =
      cta === PostCta.VIEW_GALLERY || cta === PostCta.BUY_PHOTO;

    if (ctaNeedsGallery && !dto.galleryId) {
      throw new BadRequestException(
        'A gallery ID is required for this call to action.',
      );
    }

    if (dto.galleryId) {
      const gallery = await this.prisma.gallery.findFirst({
        where: {
          id: dto.galleryId,
          isPublished: true,
        },
        select: { id: true },
      });

      if (!gallery) {
        throw new NotFoundException('Published gallery not found.');
      }
    }

    const uploaded: FinetakeUploadResult[] = [];

    try {
      await this.uploadImages(files, uploaded);

      const mediaRows = uploaded.map((asset, position) => {
        if (
          typeof asset.public_id !== 'string' ||
          asset.public_id.length === 0 ||
          typeof asset.format !== 'string' ||
          !Number.isFinite(asset.width) ||
          !Number.isFinite(asset.height) ||
          !Number.isFinite(asset.bytes)
        ) {
          throw new InternalServerErrorException(
            'Image upload returned incomplete metadata.',
          );
        }

        return {
          position,
          storageKey: asset.public_id,
          mime: MIME_BY_FORMAT[asset.format.toLowerCase()] ?? 'image/jpeg',
          width: asset.width,
          height: asset.height,
          bytes: asset.bytes,
        };
      });

      const created = await this.prisma.$transaction(
        async (tx) => {
          const post = await tx.post.create({
            data: {
              authorId: user.id,
              type: this.getPostType(user.role),
              caption,
              location: dto.location?.trim() || null,
              cta,
              galleryId: dto.galleryId || null,
            },
          });

          for (const row of mediaRows) {
            const mediaAsset = await tx.mediaAsset.create({
              data: {
                ownerId: user.id,
                kind: 'POST_IMAGE',
                storageKey: row.storageKey,
                mime: row.mime,
                width: row.width,
                height: row.height,
                bytes: row.bytes,
              },
            });

            await tx.postMedia.create({
              data: {
                postId: post.id,
                assetId: mediaAsset.id,
                position: row.position,
              },
            });
          }

          return tx.post.findUniqueOrThrow({
            where: { id: post.id },
            include: POST_INCLUDE,
          });
        },
        {
          maxWait: 5000,
          timeout: 20000,
        },
      );

      return this.serializePost(created, false, false);
    } catch (error) {
      await this.cleanupUnreferencedUploads(uploaded);

      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof ForbiddenException ||
        error instanceof InternalServerErrorException
      ) {
        throw error;
      }

      this.logger.error(
        'Failed to create Finetake post.',
        error instanceof Error ? error.stack : String(error),
      );

      throw error;
    }
  }

  async update(
    postId: string,
    userId: string,
    dto: UpdatePostDto,
    files: Express.Multer.File[] = [],
  ) {
    // ---- 1. Load the post + verify ownership -----------------------------
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      select: {
        id: true,
        authorId: true,
        cta: true,
        galleryId: true,
      },
    });
  
    if (!post) {
      throw new NotFoundException('Post not found.');
    }
  
    await this.assertOwnerOrAdmin(post.authorId, userId, 'post');
  
    // ---- 2. Validate content fields --------------------------------------
    const caption = dto.caption?.trim();
  
    if (dto.caption !== undefined) {
      if (!caption) {
        throw new BadRequestException('Post caption cannot be empty.');
      }
      if (caption.length > 2200) {
        throw new BadRequestException(
          'Post caption cannot exceed 2200 characters.',
        );
      }
    }
  
    if (files.length > MAX_IMAGES_PER_POST) {
      throw new BadRequestException(
        `A post can contain a maximum of ${MAX_IMAGES_PER_POST} images.`,
      );
    }
  
    // Effective CTA after this update (fall back to current value)
    const nextCta = dto.cta ?? post.cta;
    const nextGalleryId =
      dto.galleryId !== undefined ? dto.galleryId : post.galleryId;
  
    const ctaNeedsGallery =
      nextCta === PostCta.VIEW_GALLERY || nextCta === PostCta.BUY_PHOTO;
  
    if (ctaNeedsGallery && !nextGalleryId) {
      throw new BadRequestException(
        'A gallery ID is required for this call to action.',
      );
    }
  
    if (dto.galleryId) {
      const gallery = await this.prisma.gallery.findFirst({
        where: { id: dto.galleryId, isPublished: true },
        select: { id: true },
      });
  
      if (!gallery) {
        throw new NotFoundException('Published gallery not found.');
      }
    }
  
    // ---- 3. Upload replacement media (if any) ----------------------------
    const uploaded: FinetakeUploadResult[] = [];
    const replacingMedia = files.length > 0;
  
    try {
      if (replacingMedia) {
        await this.uploadImages(files, uploaded);
      }
  
      const mediaRows = uploaded.map((asset, position) => {
        if (
          typeof asset.public_id !== 'string' ||
          asset.public_id.length === 0 ||
          typeof asset.format !== 'string' ||
          !Number.isFinite(asset.width) ||
          !Number.isFinite(asset.height) ||
          !Number.isFinite(asset.bytes)
        ) {
          throw new InternalServerErrorException(
            'Image upload returned incomplete metadata.',
          );
        }
  
        return {
          position,
          storageKey: asset.public_id,
          mime: MIME_BY_FORMAT[asset.format.toLowerCase()] ?? 'image/jpeg',
          width: asset.width,
          height: asset.height,
          bytes: asset.bytes,
        };
      });
  
      // ---- 4. Persist everything in one transaction ----------------------
      const updated = await this.prisma.$transaction(
        async (tx) => {
          // Update scalar fields (only what was provided)
          const data: Prisma.PostUpdateInput = {};
  
          if (dto.caption !== undefined) data.caption = caption;
          if (dto.location !== undefined)
            data.location = dto.location?.trim() || null;
          if (dto.cta !== undefined) data.cta = dto.cta;
          if (dto.galleryId !== undefined)
            data.gallery = dto.galleryId
              ? { connect: { id: dto.galleryId } }
              : { disconnect: true };
  
          if (Object.keys(data).length > 0) {
            await tx.post.update({ where: { id: postId }, data });
          }
  
          // Replace media if new files were supplied
          let oldStorageKeys: string[] = [];
  
          if (replacingMedia) {
            const existing = await tx.postMedia.findMany({
              where: { postId },
              select: { asset: { select: { storageKey: true } } },
            });
            oldStorageKeys = existing.map((m) => m.asset.storageKey);
  
            // Unlink old media rows, then the assets they reference
            await tx.postMedia.deleteMany({ where: { postId } });
  
            for (const row of mediaRows) {
              const mediaAsset = await tx.mediaAsset.create({
                data: {
                  ownerId: post.authorId,
                  kind: 'POST_IMAGE',
                  storageKey: row.storageKey,
                  mime: row.mime,
                  width: row.width,
                  height: row.height,
                  bytes: row.bytes,
                },
              });
  
              await tx.postMedia.create({
                data: {
                  postId,
                  assetId: mediaAsset.id,
                  position: row.position,
                },
              });
            }
  
            // Optionally delete the orphaned MediaAsset rows (only if you
            // want hard cleanup; leave them if other posts might share them)
            await tx.mediaAsset.deleteMany({
              where: { storageKey: { in: oldStorageKeys } },
            });
          }
  
          return tx.post.findUniqueOrThrow({
            where: { id: postId },
            include: POST_INCLUDE,
          });
        },
        { maxWait: 5000, timeout: 20000 },
      );
  
      // ---- 5. Best-effort Cloudinary cleanup of old media ----------------
      if (replacingMedia) {
        // Re-query: the transaction removed rows, but we still know the keys
        const oldAssets = await this.prisma.$queryRaw<{ storageKey: string }[]>`
          SELECT "storageKey" FROM "MediaAsset" WHERE false
        `.catch(() => []); // no-op; placeholder — see note below
      }
  
      return this.serializePost(updated, false, false);
    } catch (error) {
      // Roll back uploads that never made it into the DB
      await this.cleanupUnreferencedUploads(uploaded);
  
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof ForbiddenException ||
        error instanceof InternalServerErrorException
      ) {
        throw error;
      }
  
      this.logger.error(
        'Failed to update Finetake post.',
        error instanceof Error ? error.stack : String(error),
      );
  
      throw error;
    }
  }

  async remove(postId: string, userId: string) {
    const post = await this.prisma.post.findFirst({
      where: {
        id: postId,
        deletedAt: null,
      },
      select: {
        id: true,
        authorId: true,
      },
    });

    if (!post) {
      throw new NotFoundException('Post not found.');
    }

    await this.assertOwnerOrAdmin(post.authorId, userId, 'post');

    const result = await this.prisma.post.updateMany({
      where: {
        id: postId,
        deletedAt: null,
      },
      data: { deletedAt: new Date() },
    });

    if (result.count === 0) {
      throw new NotFoundException('Post not found.');
    }

    return {
      success: true,
      message: 'Post deleted successfully.',
    };
  }

// ---------------------------------------------------------------------------
// Likes / saves
// ---------------------------------------------------------------------------

async like(postId: string, userId: string) {
  const post = await this.ensurePostExists(postId);

  const created = await this.prisma.$transaction(async (tx) => {
    const result = await tx.like.createMany({
      data: [{ userId, postId }],
      skipDuplicates: true,
    });

    if (result.count > 0) {
      await tx.post.update({
        where: { id: postId },
        data: { likeCount: { increment: result.count } },
      });
    }

    if (result.count > 0 && post.authorId !== userId) {
      await tx.notificationOutbox.create({
        data: {
          eventType: NotificationEventType.POST_LIKED,
          payload: {
            type: NotificationEventType.POST_LIKED,
            actorId: userId,
            recipientId: post.authorId,
            entityId: postId,
            createdAt: new Date().toISOString(),
          },
        },
      });
    }

    return result.count > 0;
  });

  if (created) {
    this.notify({
      type: NotificationEventType.POST_LIKED,
      actorId: userId,
      recipientId: post.authorId,
      entityId: postId,
      createdAt: new Date(),
    });
  }

  return { success: true, liked: true };
}

  async unlike(postId: string, userId: string) {
    await this.ensurePostExists(postId);

    const removed = await this.prisma.$transaction(async (tx) => {
      const result = await tx.like.deleteMany({
        where: { userId, postId },
      });

      if (result.count > 0) {
        await tx.post.update({
          where: { id: postId },
          data: { likeCount: { decrement: result.count } },
        });
      }

      return result.count > 0;
    });

    return { success: true, liked: false, removed };
  }

  async save(postId: string, userId: string) {
    await this.ensurePostExists(postId);

    await this.prisma.save.createMany({
      data: [{ userId, postId }],
      skipDuplicates: true,
    });

    return { success: true, saved: true };
  }

  async unsave(postId: string, userId: string) {
    const result = await this.prisma.save.deleteMany({
      where: { userId, postId },
    });

    return {
      success: true,
      saved: false,
      removed: result.count > 0,
    };
  }

  async savedPosts(
    userId: string,
    query: { cursor?: string; limit?: number | string } = {},
  ) {
    const limit = this.clampLimit(query.limit);
    const cursor = query.cursor ? this.decodeCursor(query.cursor) : null;

    const saves = await this.prisma.save.findMany({
      where: {
        userId,
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.createdAt } },
                {
                  createdAt: cursor.createdAt,
                  postId: { lt: cursor.id },
                },
              ],
            }
          : {}),
        post: {
          deletedAt: null,
          author: ACTIVE_AUTHOR,
        },
      },
      include: {
        post: { include: POST_INCLUDE },
      },
      orderBy: [{ createdAt: 'desc' }, { postId: 'desc' }],
      take: limit + 1,
    });

    const hasMore = saves.length > limit;
    const page = hasMore ? saves.slice(0, limit) : saves;

    const { likedIds } = await this.viewerState(
      userId,
      page.map((save) => save.postId),
    );

    const last = page[page.length - 1];

    return {
      items: page.map((save) =>
        this.serializePost(
          save.post,
          likedIds.has(save.postId),
          true,
        ),
      ),
      nextCursor:
        hasMore && last
          ? this.encodeCursor(last.createdAt, last.postId)
          : null,
      hasMore,
    };
  }

  // ---------------------------------------------------------------------------
  // Comments
  // ---------------------------------------------------------------------------

  async comments(
    postId: string,
    query: { cursor?: string; limit?: number | string } = {},
  ) {
    await this.ensurePostExists(postId);

    const limit = this.clampLimit(query.limit);
    const cursor = query.cursor ? this.decodeCursor(query.cursor) : null;

    const comments = await this.prisma.comment.findMany({
      where: {
        postId,
        deletedAt: null,
        author: ACTIVE_AUTHOR,
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.createdAt } },
                {
                  createdAt: cursor.createdAt,
                  id: { lt: cursor.id },
                },
              ],
            }
          : {}),
      },
      include: {
        author: { select: AUTHOR_SELECT },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });

    const hasMore = comments.length > limit;
    const page = hasMore ? comments.slice(0, limit) : comments;
    const last = page[page.length - 1];

    return {
      items: page.map((comment) => this.serializeComment(comment)),
      nextCursor:
        hasMore && last
          ? this.encodeCursor(last.createdAt, last.id)
          : null,
      hasMore,
    };
  }

  async addComment(
    postId: string,
    userId: string,
    dto: CreateCommentDto,
  ) {
    const body = dto.body?.trim();

    if (!body) {
      throw new BadRequestException('Comment cannot be empty.');
    }

    if (body.length > 1000) {
      throw new BadRequestException(
        'Comment cannot exceed 1000 characters.',
      );
    }

    const post = await this.ensurePostExists(postId);

    const created = await this.prisma.$transaction(async (tx) => {
      const comment = await tx.comment.create({
        data: {
          postId,
          authorId: userId,
          body,
        },
        include: {
          author: { select: AUTHOR_SELECT },
        },
      });

      await tx.post.update({
        where: { id: postId },
        data: { commentCount: { increment: 1 } },
      });

      return comment;
    });

    this.notify({
      type: NotificationEventType.POST_COMMENTED,
      actorId: userId,
      recipientId: post.authorId,
      entityId: postId,
      metadata: {
        commentId: created.id,
        preview: body.length > 80 ? `${body.slice(0, 80)}…` : body,
      },
      createdAt: new Date(),
    });

    return this.serializeComment(created);
  }

  async editComment(
    postId: string,
    commentId: string,
    userId: string,
    dto: UpdateCommentDto,
  ) {
    const body = dto.body?.trim();

    if (!body) {
      throw new BadRequestException('Comment cannot be empty.');
    }

    if (body.length > 1000) {
      throw new BadRequestException(
        'Comment cannot exceed 1000 characters.',
      );
    }

    const comment = await this.prisma.comment.findFirst({
      where: {
        id: commentId,
        postId,
        deletedAt: null,
      },
      select: {
        id: true,
        authorId: true,
      },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found.');
    }

    await this.assertOwnerOrAdmin(comment.authorId, userId, 'comment');

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.comment.updateMany({
        where: {
          id: commentId,
          postId,
          deletedAt: null,
        },
        data: { body },
      });

      if (result.count === 0) {
        throw new NotFoundException('Comment not found.');
      }

      return tx.comment.findFirst({
        where: {
          id: commentId,
          postId,
          deletedAt: null,
        },
        include: {
          author: { select: AUTHOR_SELECT },
        },
      });
    });

    if (!updated) {
      throw new NotFoundException('Comment not found.');
    }

    return this.serializeComment(updated);
  }

  async removeComment(
    postId: string,
    commentId: string,
    userId: string,
  ) {
    const comment = await this.prisma.comment.findFirst({
      where: {
        id: commentId,
        postId,
        deletedAt: null,
      },
      select: {
        id: true,
        postId: true,
        authorId: true,
      },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found.');
    }

    await this.assertOwnerOrAdmin(comment.authorId, userId, 'comment');

    await this.prisma.$transaction(async (tx) => {
      const result = await tx.comment.updateMany({
        where: {
          id: commentId,
          postId,
          deletedAt: null,
        },
        data: { deletedAt: new Date() },
      });

      if (result.count > 0) {
        await tx.post.update({
          where: { id: postId },
          data: { commentCount: { decrement: 1 } },
        });
      }
    });

    return {
      success: true,
      message: 'Comment deleted successfully.',
    };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private clampLimit(limit?: number | string): number {
    const parsed = Number(limit);

    if (!Number.isFinite(parsed) || parsed <= 0) {
      return 20;
    }

    return Math.min(Math.floor(parsed), 50);
  }

  private encodeCursor(
    createdAt: Date,
    id: string,
    likeCount?: number,
  ): string {
    return Buffer.from(
      JSON.stringify({
        t: createdAt.toISOString(),
        id,
        ...(likeCount !== undefined ? { l: likeCount } : {}),
      }),
    ).toString('base64url');
  }

  private decodeCursor(raw: string): DecodedCursor {
    try {
      if (
        typeof raw !== 'string' ||
        raw.length === 0 ||
        raw.length > MAX_CURSOR_LENGTH
      ) {
        throw new Error('Invalid cursor length.');
      }

      const parsed = JSON.parse(
        Buffer.from(raw, 'base64url').toString('utf8'),
      ) as {
        t?: unknown;
        id?: unknown;
        l?: unknown;
      };

      if (
        typeof parsed.t !== 'string' ||
        typeof parsed.id !== 'string' ||
        parsed.id.length === 0
      ) {
        throw new Error('Invalid cursor fields.');
      }

      const createdAt = new Date(parsed.t);

      if (
        Number.isNaN(createdAt.getTime()) ||
        createdAt.toISOString() !== parsed.t
      ) {
        throw new Error('Invalid cursor date.');
      }

      if (
        parsed.l !== undefined &&
        (typeof parsed.l !== 'number' ||
          !Number.isSafeInteger(parsed.l) ||
          parsed.l < 0)
      ) {
        throw new Error('Invalid cursor like count.');
      }

      return {
        createdAt,
        id: parsed.id,
        likeCount: parsed.l as number | undefined,
      };
    } catch {
      throw new BadRequestException('Invalid cursor.');
    }
  }

  private async viewerState(
    userId: string | undefined,
    postIds: string[],
  ) {
    const likedIds = new Set<string>();
    const savedIds = new Set<string>();

    if (!userId || postIds.length === 0) {
      return { likedIds, savedIds };
    }

    const [likes, saves] = await Promise.all([
      this.prisma.like.findMany({
        where: {
          userId,
          postId: { in: postIds },
        },
        select: { postId: true },
      }),
      this.prisma.save.findMany({
        where: {
          userId,
          postId: { in: postIds },
        },
        select: { postId: true },
      }),
    ]);

    likes.forEach((like) => likedIds.add(like.postId));
    saves.forEach((save) => savedIds.add(save.postId));

    return { likedIds, savedIds };
  }

  private async assertOwnerOrAdmin(
    ownerId: string,
    userId: string,
    what: 'post' | 'comment',
  ) {
    if (ownerId === userId) {
      return;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    if (user.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        `You cannot delete another user's ${what}.`,
      );
    }
  }

  private async ensurePostExists(postId: string) {
    const post = await this.prisma.post.findFirst({
      where: {
        id: postId,
        deletedAt: null,
        author: ACTIVE_AUTHOR,
      },
      select: {
        id: true,
        authorId: true,
      },
    });

    if (!post) {
      throw new NotFoundException('Post not found.');
    }

    return post;
  }

  private notify(event: NotificationEvent): void {
    if (event.actorId === event.recipientId) {
      return;
    }

    void this.notifications.emit(event).catch((error: unknown) => {
      this.logger.error(
        `Failed to enqueue notification event: ${event.type}`,
        error instanceof Error ? error.stack : String(error),
      );
    });
  }

  private getPostType(role: Role): PostType {
    switch (role) {
      case Role.PHOTOGRAPHER:
        return PostType.PHOTOGRAPHER;

      case Role.EDITOR:
        return PostType.EDITOR;

      case Role.STUDIO:
        return PostType.STUDIO;

      case Role.SUPER_ADMIN:
        return PostType.PLATFORM;

      case Role.CUSTOMER:
      default:
        return PostType.MEMBER;
    }
  }

  // ---------------------------------------------------------------------------
  // Serializers
  // ---------------------------------------------------------------------------

  private avatarUrl(storageKey?: string | null): string | null {
    return storageKey
      ? this.cloudinary.getPublicImageUrl(storageKey, 200)
      : null;
  }

  private serializeAuthor(author: AuthorRow) {
    return {
      id: author.id,
      handle: author.handle,
      displayName: author.displayName,
      role: author.role,
      verified: author.verified,
      avatarUrl: this.avatarUrl(author.avatarAsset?.storageKey),
    };
  }

  private serializePost(
    post: PostWithRelations,
    likedByMe: boolean,
    savedByMe: boolean,
  ) {
    return {
      id: post.id,
      type: post.type,
      caption: post.caption,
      location: post.location,
      cta: post.cta,
      createdAt: post.createdAt,
      likeCount: post._count.likes,
      commentCount: post._count.comments,
      likedByMe,
      savedByMe,
      author: this.serializeAuthor(post.author),
      media: post.media.map((media) => ({
        url: this.cloudinary.getPublicImageUrl(
          media.asset.storageKey,
          1080,
        ),
        width: media.asset.width,
        height: media.asset.height,
      })),
      gallery: post.gallery
        ? {
            id: post.gallery.id,
            title: post.gallery.title,
            photoCount: post.gallery._count.photos,
          }
        : null,
    };
  }

  private serializeComment(comment: CommentRow) {
    const author = this.serializeAuthor(comment.author);

    return {
      id: comment.id,
      body: comment.body,
      createdAt: comment.createdAt,
      author: {
        id: author.id,
        handle: author.handle,
        displayName: author.displayName,
        verified: author.verified,
        avatarUrl: author.avatarUrl,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Upload helpers
  // ---------------------------------------------------------------------------

  private async uploadImages(
    files: Express.Multer.File[],
    uploaded: FinetakeUploadResult[],
  ): Promise<void> {
    for (let i = 0; i < files.length; i += UPLOAD_CONCURRENCY) {
      const batch = files.slice(i, i + UPLOAD_CONCURRENCY);

      const results = await Promise.allSettled(
        batch.map((file) =>
          this.cloudinary.uploadMedia(
            file,
            FinetakeUploadType.COMMUNITY_POST_IMAGE,
          ),
        ),
      );

      let failure: unknown;

      for (const result of results) {
        if (result.status === 'fulfilled') {
          uploaded.push(result.value);
        } else if (failure === undefined) {
          failure = result.reason;
        }
      }

      if (failure !== undefined) {
        throw failure;
      }
    }
  }

  private async cleanupUnreferencedUploads(
    assets: FinetakeUploadResult[],
  ): Promise<void> {
    if (assets.length === 0) {
      return;
    }

    const validAssets = assets.filter(
      (asset) =>
        typeof asset.public_id === 'string' &&
        asset.public_id.length > 0,
    );

    if (validAssets.length === 0) {
      return;
    }

    const keys = [...new Set(validAssets.map((asset) => asset.public_id))];

    try {
      const referenced = await this.prisma.mediaAsset.findMany({
        where: {
          storageKey: { in: keys },
        },
        select: { storageKey: true },
      });

      const referencedKeys = new Set(
        referenced.map((asset) => asset.storageKey),
      );

      const orphaned = validAssets.filter(
        (asset) => !referencedKeys.has(asset.public_id),
      );

      const results = await Promise.allSettled(
        orphaned.map((asset) =>
          this.cloudinary.deleteMedia(asset.public_id, 'image'),
        ),
      );

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          this.logger.warn(
            `Could not clean up Cloudinary asset ${
              orphaned[index].public_id
            }: ${
              result.reason instanceof Error
                ? result.reason.message
                : String(result.reason)
            }`,
          );
        }
      });
    } catch (error) {
      this.logger.warn(
        `Orphan cleanup skipped for [${keys.join(', ')}]: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
