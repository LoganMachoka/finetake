import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, PostType, Role } from '@prisma/client';
import { pageOf, CursorPageDto } from '../common/dto/pagination.dto';
import { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { ProcessedImage, StorageService } from '../storage/storage.service';
import { CreateCommentDto, CreatePostDto, FeedQueryDto } from './dto/posts.dto';

const authorSelect = { id: true, handle: true, displayName: true, role: true, verified: true, avatarAssetId: true } satisfies Prisma.UserSelect;
const postInclude = {
  author: { select: authorSelect },
  media: { orderBy: { position: 'asc' as const }, select: { assetId: true, asset: { select: { width: true, height: true } } } },
  gallery: { select: { id: true, title: true, _count: { select: { photos: true } } } },
} satisfies Prisma.PostInclude;
type PostRow = Prisma.PostGetPayload<{ include: typeof postInclude }>;

const POST_TYPE: Record<Role, PostType> = { CUSTOMER: 'MEMBER', PHOTOGRAPHER: 'PHOTOGRAPHER', EDITOR: 'EDITOR', STUDIO: 'STUDIO', SUPER_ADMIN: 'PLATFORM' };
const url = (id: string) => `/api/v1/media/${id}`;

@Injectable()
export class PostsService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  private async shape(rows: PostRow[], viewerId?: string) {
    const ids = rows.map((r) => r.id);
    const [liked, saved] = viewerId && ids.length
      ? await Promise.all([
          this.prisma.like.findMany({ where: { userId: viewerId, postId: { in: ids } }, select: { postId: true } }),
          this.prisma.save.findMany({ where: { userId: viewerId, postId: { in: ids } }, select: { postId: true } }),
        ])
      : [[], []];
    const l = new Set(liked.map((x) => x.postId));
    const s = new Set(saved.map((x) => x.postId));
    return rows.map((p) => ({
      id: p.id, type: p.type, caption: p.caption, location: p.location, cta: p.cta, createdAt: p.createdAt,
      likeCount: p.likeCount, commentCount: p.commentCount, likedByMe: l.has(p.id), savedByMe: s.has(p.id),
      author: { id: p.author.id, handle: p.author.handle, displayName: p.author.displayName, role: p.author.role, verified: p.author.verified, avatarUrl: p.author.avatarAssetId ? url(p.author.avatarAssetId) : null },
      media: p.media.map((m) => ({ url: url(m.assetId), width: m.asset.width, height: m.asset.height })),
      gallery: p.gallery ? { id: p.gallery.id, title: p.gallery.title, photoCount: p.gallery._count.photos } : null,
    }));
  }

  async feed(q: FeedQueryDto, viewerId?: string) {
    const where: Prisma.PostWhereInput = { deletedAt: null, author: { status: 'ACTIVE' } };
    if (q.author) where.author = { status: 'ACTIVE', handle: q.author.toLowerCase() };
    switch (q.section) {
      case 'FOLLOWING':
        if (!viewerId) throw new ForbiddenException('Login to see people you follow');
        where.author = { status: 'ACTIVE', followers: { some: { followerId: viewerId } } };
        break;
      case 'PHOTOGRAPHERS': where.author = { status: 'ACTIVE', role: 'PHOTOGRAPHER' }; break;
      case 'EDITORS': where.author = { status: 'ACTIVE', role: 'EDITOR' }; break;
      case 'STUDIOS': where.author = { status: 'ACTIVE', role: 'STUDIO' }; break;
    }
    const orderBy: Prisma.PostOrderByWithRelationInput[] = q.section === 'POPULAR'
      ? [{ likeCount: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }]
      : [{ createdAt: 'desc' }, { id: 'desc' }];
    const rows = await this.prisma.post.findMany({ where, orderBy, include: postInclude, take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}) });
    const { items, nextCursor } = pageOf(rows, q.limit);
    return { items: await this.shape(items, viewerId), nextCursor };
  }

  async get(id: string, viewerId?: string) {
    const p = await this.prisma.post.findFirst({ where: { id, deletedAt: null }, include: postInclude });
    if (!p) throw new NotFoundException('Post not found');
    return (await this.shape([p], viewerId))[0];
  }

  async create(user: AuthUser, dto: CreatePostDto, files: Express.Multer.File[]) {
    if (!files?.length) throw new BadRequestException('At least one image is required');
    const cta = dto.cta ?? 'NONE';
    if (cta === 'VIEW_GALLERY' || dto.galleryId) {
      const g = dto.galleryId && (await this.prisma.gallery.findFirst({ where: { id: dto.galleryId, ownerId: user.id, isPublished: true }, select: { id: true } }));
      if (!g) throw new BadRequestException('galleryId must be one of your published galleries');
    }
    if (['BOOK_PHOTOGRAPHER', 'HIRE_EDITOR'].includes(cta) && !['PHOTOGRAPHER', 'EDITOR', 'STUDIO'].includes(user.role)) {
      throw new ForbiddenException('Only creators can attach booking/hiring actions');
    }
    const processed: ProcessedImage[] = [];
    try {
      for (const f of files) processed.push(await this.storage.savePostImage(f.buffer));
      const post = await this.prisma.$transaction(async (tx) => {
        const created = await tx.post.create({ data: { authorId: user.id, type: POST_TYPE[user.role], caption: dto.caption.trim(), location: dto.location?.trim() || null, cta, galleryId: dto.galleryId ?? null } });
        for (const [i, p] of processed.entries()) {
          const asset = await tx.mediaAsset.create({ data: { ownerId: user.id, kind: 'POST_IMAGE', storageKey: p.key, mime: p.mime, width: p.width, height: p.height, bytes: p.bytes } });
          await tx.postMedia.create({ data: { postId: created.id, assetId: asset.id, position: i } });
        }
        return created;
      });
      return this.get(post.id, user.id);
    } catch (e) {
      await Promise.all(processed.map((p) => this.storage.remove(p.key)));
      throw e;
    }
  }

  async remove(user: AuthUser, id: string) {
    const p = await this.prisma.post.findFirst({ where: { id, deletedAt: null }, select: { authorId: true } });
    if (!p) throw new NotFoundException('Post not found');
    if (p.authorId !== user.id && user.role !== 'SUPER_ADMIN') throw new ForbiddenException();
    await this.prisma.post.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  private async assertPost(id: string) {
    if (!(await this.prisma.post.findFirst({ where: { id, deletedAt: null }, select: { id: true } }))) throw new NotFoundException('Post not found');
  }

  async like(userId: string, postId: string) {
    await this.assertPost(postId);
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.like.createMany({ data: [{ userId, postId }], skipDuplicates: true });
      if (r.count) await tx.post.update({ where: { id: postId }, data: { likeCount: { increment: 1 } } });
    });
    return { liked: true };
  }
  async unlike(userId: string, postId: string) {
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.like.deleteMany({ where: { userId, postId } });
      if (r.count) await tx.post.update({ where: { id: postId }, data: { likeCount: { decrement: 1 } } });
    });
    return { liked: false };
  }
  async save(userId: string, postId: string) {
    await this.assertPost(postId);
    await this.prisma.save.createMany({ data: [{ userId, postId }], skipDuplicates: true });
    return { saved: true };
  }
  async unsave(userId: string, postId: string) {
    await this.prisma.save.deleteMany({ where: { userId, postId } });
    return { saved: false };
  }
  async savedPosts(userId: string, q: CursorPageDto) {
    const rows = await this.prisma.post.findMany({
      where: { deletedAt: null, saves: { some: { userId } } }, include: postInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const { items, nextCursor } = pageOf(rows, q.limit);
    return { items: await this.shape(items, userId), nextCursor };
  }

  async comments(postId: string, q: CursorPageDto) {
    await this.assertPost(postId);
    const rows = await this.prisma.comment.findMany({
      where: { postId, deletedAt: null }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      select: { id: true, body: true, createdAt: true, author: { select: authorSelect } },
    });
    const { items, nextCursor } = pageOf(rows, q.limit);
    return { items: items.map((c) => ({ id: c.id, body: c.body, createdAt: c.createdAt, author: { id: c.author.id, handle: c.author.handle, displayName: c.author.displayName, verified: c.author.verified, avatarUrl: c.author.avatarAssetId ? url(c.author.avatarAssetId) : null } })), nextCursor };
  }
  async addComment(userId: string, postId: string, dto: CreateCommentDto) {
    await this.assertPost(postId);
    const [c] = await this.prisma.$transaction([
      this.prisma.comment.create({ data: { postId, authorId: userId, body: dto.body.trim() }, select: { id: true, body: true, createdAt: true } }),
      this.prisma.post.update({ where: { id: postId }, data: { commentCount: { increment: 1 } } }),
    ]);
    return c;
  }
  async removeComment(user: AuthUser, postId: string, commentId: string) {
    const c = await this.prisma.comment.findFirst({ where: { id: commentId, postId, deletedAt: null }, select: { authorId: true } });
    if (!c) throw new NotFoundException();
    if (c.authorId !== user.id && user.role !== 'SUPER_ADMIN') throw new ForbiddenException();
    await this.prisma.$transaction([
      this.prisma.comment.update({ where: { id: commentId }, data: { deletedAt: new Date() } }),
      this.prisma.post.update({ where: { id: postId }, data: { commentCount: { decrement: 1 } } }),
    ]);
  }
}
