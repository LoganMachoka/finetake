import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, PostCta, PostType, Role } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

import {
  CreateCommentDto,
  CreatePostDto,
  UpdateCommentDto,
} from "./dto/posts.dto";
import {
  FinetakeCloudinaryService,
  FinetakeUploadResult,
  FinetakeUploadType,
} from "src/shared/cloudinary/cloudinary.service";
import { NotificationEventsService } from "../notifications/events/notification-event.service";
import { NotificationEvent } from "../notifications/events/notification-event.interface";
import { NotificationEventType } from "../notifications/events/notification-event.type";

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
    orderBy: { position: "asc" as const },
    include: {
      asset: { select: { storageKey: true, width: true, height: true } },
    },
  },
  gallery: {
    select: { id: true, title: true, _count: { select: { photos: true } } },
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
type AuthorRow = Prisma.UserGetPayload<{ select: typeof AUTHOR_SELECT }>;
type CommentRow = Prisma.CommentGetPayload<{
  include: { author: { select: typeof AUTHOR_SELECT } };
}>;

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

const ACTIVE_AUTHOR = { status: "ACTIVE", deletedAt: null } as const;
const MAX_IMAGES_PER_POST = 10;
const UPLOAD_CONCURRENCY = 3;
const MIME_BY_FORMAT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

type DecodedCursor = { createdAt: Date; id: string; likeCount?: number };

@Injectable()
export class PostsService {
  private readonly logger = new Logger(PostsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: FinetakeCloudinaryService,
    private readonly notifications: NotificationEventsService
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
      author?: string; // creator handle (matches FeedQueryDto.author)
    }
  ) {
    const limit = this.clampLimit(query.limit);
    const section = (query.section || "FOR_YOU").toUpperCase();

    const where: Prisma.PostWhereInput = {
      deletedAt: null,
      author: ACTIVE_AUTHOR,
    };
    const and: Prisma.PostWhereInput[] = [];

    // Author filter by handle. Kept in `and` (not `where.author`) because the
    // section switch below reassigns `where.author`, which would drop it.
    const authorHandle = query.author?.trim();
    if (authorHandle) {
      and.push({
        author: { handle: { equals: authorHandle, mode: "insensitive" } },
      });
    }

    const search = query.q?.trim();
    if (search) {
      and.push({
        OR: [
          { caption: { contains: search, mode: "insensitive" } },
          { location: { contains: search, mode: "insensitive" } },
          {
            author: { displayName: { contains: search, mode: "insensitive" } },
          },
          { author: { handle: { contains: search, mode: "insensitive" } } },
        ],
      });
    }

    switch (section) {
      case "FOLLOWING":
        if (!userId) {
          throw new ForbiddenException(
            "Sign in to view posts from accounts you follow."
          );
        }
        where.author = {
          is: { ...ACTIVE_AUTHOR, followers: { some: { followerId: userId } } },
        };
        break;
      case "PHOTOGRAPHERS":
        where.author = { is: { role: Role.PHOTOGRAPHER, ...ACTIVE_AUTHOR } };
        break;
      case "EDITORS":
        where.author = { is: { role: Role.EDITOR, ...ACTIVE_AUTHOR } };
        break;
      case "STUDIOS":
        where.author = { is: { role: Role.STUDIO, ...ACTIVE_AUTHOR } };
        break;
      case "POPULAR":
      case "FOR_YOU":
        break;
      default:
        throw new BadRequestException("Invalid feed section.");
    }

    const popular = section === "POPULAR";

    // Opaque, self-contained cursor: keeps working even if the row it points to
    // is deleted or its like count changes between pages.
    if (query.cursor) {
      const c = this.decodeCursor(query.cursor);

      if (popular) {
        if (c.likeCount === undefined)
          throw new BadRequestException("Invalid cursor.");
        and.push({
          OR: [
            { likeCount: { lt: c.likeCount } },
            { likeCount: c.likeCount, createdAt: { lt: c.createdAt } },
            {
              likeCount: c.likeCount,
              createdAt: c.createdAt,
              id: { lt: c.id },
            },
          ],
        });
      } else {
        and.push({
          OR: [
            { createdAt: { lt: c.createdAt } },
            { createdAt: c.createdAt, id: { lt: c.id } },
          ],
        });
      }
    }

    if (and.length) where.AND = and;

    const orderBy: Prisma.PostOrderByWithRelationInput[] = popular
      ? [{ likeCount: "desc" }, { createdAt: "desc" }, { id: "desc" }]
      : [{ createdAt: "desc" }, { id: "desc" }];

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
      page.map((p) => p.id)
    );

    const last = page[page.length - 1];

    return {
      items: page.map((p) =>
        this.serializePost(p, likedIds.has(p.id), savedIds.has(p.id))
      ),
      nextCursor:
        hasMore && last
          ? this.encodeCursor(
              last.createdAt,
              last.id,
              popular ? last.likeCount : undefined
            )
          : null,
      hasMore,
    };
  }

  async get(postId: string, userId?: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null, author: ACTIVE_AUTHOR },
      include: POST_INCLUDE,
    });

    if (!post) throw new NotFoundException("Post not found.");

    const { likedIds, savedIds } = await this.viewerState(userId, [postId]);
    return this.serializePost(post, likedIds.has(postId), savedIds.has(postId));
  }

  // ---------------------------------------------------------------------------
  // Create / delete
  // ---------------------------------------------------------------------------

  /**
   * Cloudinary uploads run before the DB transaction. If anything fails afterwards,
   * uploads that are not referenced by a MediaAsset row are deleted.
   */
  async create(
    userId: string,
    dto: CreatePostDto,
    files: Express.Multer.File[] = []
  ) {
    const caption = dto.caption?.trim();

    if (!caption) throw new BadRequestException("Post caption is required.");
    if (caption.length > 2200) {
      throw new BadRequestException(
        "Post caption cannot exceed 2200 characters."
      );
    }
    if (files.length > MAX_IMAGES_PER_POST) {
      throw new BadRequestException(
        `A post can contain a maximum of ${MAX_IMAGES_PER_POST} images.`
      );
    }

    const user = await this.prisma.user.findFirst({
      where: { id: userId, status: "ACTIVE", deletedAt: null },
      select: { id: true, role: true },
    });
    if (!user) throw new ForbiddenException("Your account is not active.");

    const cta = dto.cta ?? PostCta.NONE;
    const ctaNeedsGallery =
      cta === PostCta.VIEW_GALLERY || cta === PostCta.BUY_PHOTO;

    if (ctaNeedsGallery && !dto.galleryId) {
      throw new BadRequestException(
        "A gallery ID is required for this call to action."
      );
    }

    if (dto.galleryId) {
      // NOTE: any published gallery may be referenced, not only the author's own.
      // To restrict to the author's galleries, add `ownerId: user.id` below.
      const gallery = await this.prisma.gallery.findFirst({
        where: { id: dto.galleryId, isPublished: true },
        select: { id: true },
      });
      if (!gallery) throw new NotFoundException("Published gallery not found.");
    }

    const uploaded: FinetakeUploadResult[] = [];

    try {
      await this.uploadImages(files, uploaded);

      // Validate Cloudinary metadata before opening the transaction.
      const mediaRows = uploaded.map((asset, position) => {
        const storageKey = asset.public_id;

        if (
          !storageKey ||
          !asset.format ||
          asset.width == null ||
          asset.height == null ||
          !Number.isFinite(asset.bytes)
        ) {
          throw new InternalServerErrorException(
            "Image upload returned incomplete metadata."
          );
        }

        return {
          position,
          storageKey,
          mime: MIME_BY_FORMAT[asset.format] ?? "image/jpeg",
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
                kind: "POST_IMAGE",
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
        // Prisma's default is 5s, too tight for up to 21 queries on a remote DB.
        { maxWait: 5_000, timeout: 20_000 }
      );

      return this.serializePost(created, false, false);
    } catch (error) {
      await this.cleanupUnreferencedUploads(uploaded);

      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }

      this.logger.error(
        "Failed to create Finetake post.",
        error instanceof Error ? error.stack : String(error)
      );
      throw error;
    }
  }

  /** Soft-delete. Author or SUPER_ADMIN only. */
  async remove(postId: string, userId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      select: { id: true, authorId: true },
    });
    if (!post) throw new NotFoundException("Post not found.");

    await this.assertOwnerOrAdmin(post.authorId, userId, "post");

    await this.prisma.post.updateMany({
      where: { id: postId, deletedAt: null },
      data: { deletedAt: new Date() },
    });

    return { success: true, message: "Post deleted successfully." };
  }

  // ---------------------------------------------------------------------------
  // Likes / saves (all idempotent)
  // ---------------------------------------------------------------------------

  async like(postId: string, userId: string) {
    const post = await this.ensurePostExists(postId);

    const created = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.like.createMany({
        data: [{ userId, postId }],
        skipDuplicates: true,
      });

      if (count > 0) {
        await tx.post.update({
          where: { id: postId },
          data: { likeCount: { increment: 1 } },
        });
      }
      return count > 0;
    });

    // Emit after commit, and only for a genuinely new like (repeat requests
    // are idempotent and must not re-notify).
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
      const result = await tx.like.deleteMany({ where: { userId, postId } });

      if (result.count > 0) {
        await tx.post.update({
          where: { id: postId },
          data: { likeCount: { decrement: 1 } },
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
    return { success: true, saved: false, removed: result.count > 0 };
  }

  async savedPosts(
    userId: string,
    query: { cursor?: string; limit?: number | string } = {}
  ) {
    const limit = this.clampLimit(query.limit);
    const c = query.cursor ? this.decodeCursor(query.cursor) : null;

    const saves = await this.prisma.save.findMany({
      where: {
        userId,
        ...(c
          ? {
              OR: [
                { createdAt: { lt: c.createdAt } },
                { createdAt: c.createdAt, postId: { lt: c.id } },
              ],
            }
          : {}),
        post: { deletedAt: null, author: ACTIVE_AUTHOR },
      },
      include: { post: { include: POST_INCLUDE } },
      orderBy: [{ createdAt: "desc" }, { postId: "desc" }],
      take: limit + 1,
    });

    const hasMore = saves.length > limit;
    const page = hasMore ? saves.slice(0, limit) : saves;

    const { likedIds } = await this.viewerState(
      userId,
      page.map((s) => s.postId)
    );

    const last = page[page.length - 1];

    return {
      items: page.map((s) =>
        this.serializePost(s.post, likedIds.has(s.postId), true)
      ),
      nextCursor:
        hasMore && last ? this.encodeCursor(last.createdAt, last.postId) : null,
      hasMore,
    };
  }

  // ---------------------------------------------------------------------------
  // Comments
  // ---------------------------------------------------------------------------

  async comments(
    postId: string,
    query: { cursor?: string; limit?: number | string } = {}
  ) {
    await this.ensurePostExists(postId);

    const limit = this.clampLimit(query.limit);
    const c = query.cursor ? this.decodeCursor(query.cursor) : null;

    const comments = await this.prisma.comment.findMany({
      where: {
        postId,
        deletedAt: null,
        author: ACTIVE_AUTHOR,
        ...(c
          ? {
              OR: [
                { createdAt: { lt: c.createdAt } },
                { createdAt: c.createdAt, id: { lt: c.id } },
              ],
            }
          : {}),
      },
      include: { author: { select: AUTHOR_SELECT } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
    });

    const hasMore = comments.length > limit;
    const page = hasMore ? comments.slice(0, limit) : comments;
    const last = page[page.length - 1];

    return {
      items: page.map((c) => this.serializeComment(c)),
      nextCursor:
        hasMore && last ? this.encodeCursor(last.createdAt, last.id) : null,
      hasMore,
    };
  }

  async addComment(postId: string, userId: string, dto: CreateCommentDto) {
    const body = dto.body?.trim();

    if (!body) throw new BadRequestException("Comment cannot be empty.");
    if (body.length > 1000) {
      throw new BadRequestException("Comment cannot exceed 1000 characters.");
    }

    const post = await this.ensurePostExists(postId);

    const created = await this.prisma.$transaction(async (tx) => {
      const comment = await tx.comment.create({
        data: { postId, authorId: userId, body },
        include: { author: { select: AUTHOR_SELECT } },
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
    dto: UpdateCommentDto
  ) {
    const body = dto.body?.trim();

    if (!body) {
      throw new BadRequestException("Comment cannot be empty.");
    }

    if (body.length > 1000) {
      throw new BadRequestException("Comment cannot exceed 1000 characters.");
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
      throw new NotFoundException("Comment not found.");
    }

    await this.assertOwnerOrAdmin(comment.authorId, userId, "comment");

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
        throw new NotFoundException("Comment not found.");
      }

      return tx.comment.findFirst({
        where: {
          id: commentId,
          postId,
          deletedAt: null,
        },
        include: {
          author: {
            select: AUTHOR_SELECT,
          },
        },
      });
    });

    if (!updated) {
      throw new NotFoundException("Comment not found.");
    }

    return this.serializeComment(updated);
  }

  async removeComment(postId: string, commentId: string, userId: string) {
    // Scoped by postId so a comment can't be deleted through another post's URL.
    const comment = await this.prisma.comment.findFirst({
      where: { id: commentId, postId, deletedAt: null },
      select: { id: true, postId: true, authorId: true },
    });
    if (!comment) throw new NotFoundException("Comment not found.");

    await this.assertOwnerOrAdmin(comment.authorId, userId, "comment");

    await this.prisma.$transaction(async (tx) => {
      const result = await tx.comment.updateMany({
        where: { id: commentId, deletedAt: null },
        data: { deletedAt: new Date() },
      });

      if (result.count > 0) {
        await tx.post.update({
          where: { id: comment.postId },
          data: { commentCount: { decrement: 1 } },
        });
      }
    });

    return { success: true, message: "Comment deleted successfully." };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private clampLimit(limit?: number | string): number {
    return Math.min(Math.max(Number(limit) || 20, 1), 50);
  }

  private encodeCursor(
    createdAt: Date,
    id: string,
    likeCount?: number
  ): string {
    return Buffer.from(
      JSON.stringify({
        t: createdAt.toISOString(),
        id,
        ...(likeCount !== undefined ? { l: likeCount } : {}),
      })
    ).toString("base64url");
  }

  private decodeCursor(raw: string): DecodedCursor {
    try {
      const parsed = JSON.parse(
        Buffer.from(raw, "base64url").toString("utf8")
      ) as {
        t?: unknown;
        id?: unknown;
        l?: unknown;
      };
      const createdAt = new Date(String(parsed.t));

      if (typeof parsed.id !== "string" || Number.isNaN(createdAt.getTime())) {
        throw new Error("bad cursor");
      }
      return {
        createdAt,
        id: parsed.id,
        likeCount: typeof parsed.l === "number" ? parsed.l : undefined,
      };
    } catch {
      throw new BadRequestException("Invalid cursor.");
    }
  }

  private async viewerState(userId: string | undefined, postIds: string[]) {
    const likedIds = new Set<string>();
    const savedIds = new Set<string>();

    if (!userId || postIds.length === 0) return { likedIds, savedIds };

    const [likes, saves] = await Promise.all([
      this.prisma.like.findMany({
        where: { userId, postId: { in: postIds } },
        select: { postId: true },
      }),
      this.prisma.save.findMany({
        where: { userId, postId: { in: postIds } },
        select: { postId: true },
      }),
    ]);

    likes.forEach((l) => likedIds.add(l.postId));
    saves.forEach((s) => savedIds.add(s.postId));
    return { likedIds, savedIds };
  }

  private async assertOwnerOrAdmin(
    ownerId: string,
    userId: string,
    what: "post" | "comment"
  ) {
    if (ownerId === userId) return;

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (!user) throw new NotFoundException("User not found.");

    if (user.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(`You cannot delete another user’s ${what}.`);
    }
  }

  private async ensurePostExists(postId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null, author: ACTIVE_AUTHOR },
      select: { id: true, authorId: true },
    });
    if (!post) throw new NotFoundException("Post not found.");
    return post;
  }

  /**
   * Fire-and-forget. A notification failure must never fail the user's action,
   * so it is swallowed and logged. Self-actions are skipped here too (the
   * decision service also guards this) to avoid pointless events.
   */
  private notify(event: NotificationEvent): void {
    if (event.actorId === event.recipientId) return;

    try {
      this.notifications.emit(event);
    } catch (error) {
      this.logger.warn(
        `Failed to emit ${event.type}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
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
  // Serializers (match the frontend `Post` / `CommentItem` models)
  // ---------------------------------------------------------------------------

  private avatarUrl(storageKey?: string | null): string | null {
    return storageKey
      ? this.cloudinary.getPublicImageUrl(storageKey, 200)
      : null;
  }

  private serializeAuthor(a: AuthorRow) {
    return {
      id: a.id,
      handle: a.handle,
      displayName: a.displayName,
      role: a.role,
      verified: a.verified,
      avatarUrl: this.avatarUrl(a.avatarAsset?.storageKey),
    };
  }

  private serializePost(
    post: PostWithRelations,
    likedByMe: boolean,
    savedByMe: boolean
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
      media: post.media.map((m) => ({
        url: this.cloudinary.getPublicImageUrl(m.asset.storageKey, 1080),
        width: m.asset.width,
        height: m.asset.height,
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

  private serializeComment(c: CommentRow) {
    const a = this.serializeAuthor(c.author);
    return {
      id: c.id,
      body: c.body,
      createdAt: c.createdAt,
      // Frontend `CommentItem.author` is Omit<PostAuthor, 'role'>.
      author: {
        id: a.id,
        handle: a.handle,
        displayName: a.displayName,
        verified: a.verified,
        avatarUrl: a.avatarUrl,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Upload helpers
  // ---------------------------------------------------------------------------

  /**
   * Uploads in small parallel batches. Every successful upload is pushed to `uploaded`
   * (in file order) so the caller can clean up if a later step fails.
   */
  private async uploadImages(
    files: Express.Multer.File[],
    uploaded: FinetakeUploadResult[]
  ) {
    for (let i = 0; i < files.length; i += UPLOAD_CONCURRENCY) {
      const batch = files.slice(i, i + UPLOAD_CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map((file) =>
          this.cloudinary.uploadMedia(
            file,
            FinetakeUploadType.COMMUNITY_POST_IMAGE
          )
        )
      );

      let failure: unknown;
      for (const r of results) {
        if (r.status === "fulfilled") uploaded.push(r.value);
        else if (failure === undefined) failure = r.reason;
      }
      if (failure !== undefined) throw failure;
    }
  }

  /** Deletes uploads that never made it into a MediaAsset row. */
  private async cleanupUnreferencedUploads(assets: FinetakeUploadResult[]) {
    if (assets.length === 0) return;

    // Cloudinary uses public_id, not publicId.
    const validAssets = assets.filter(
      (asset) =>
        typeof asset.public_id === "string" && asset.public_id.length > 0
    );

    if (validAssets.length === 0) return;

    const keys = validAssets.map((asset) => asset.public_id);

    try {
      const referenced = await this.prisma.mediaAsset.findMany({
        where: {
          storageKey: { in: keys },
        },
        select: { storageKey: true },
      });

      const keep = new Set(referenced.map((asset) => asset.storageKey));

      await Promise.allSettled(
        validAssets
          .filter((asset) => !keep.has(asset.public_id))
          .map(async (asset) => {
            try {
              await this.cloudinary.deleteMedia(asset.public_id, "image");
            } catch (error) {
              this.logger.warn(
                `Could not clean up Cloudinary asset ${asset.public_id}: ${
                  error instanceof Error ? error.message : String(error)
                }`
              );
            }
          })
      );
    } catch (error) {
      this.logger.warn(
        `Orphan cleanup skipped for [${keys.join(", ")}]: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }
}