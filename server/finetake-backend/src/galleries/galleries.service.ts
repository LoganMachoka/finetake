import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthUser } from '../common/types';
import { pageOf, CursorPageDto } from '../common/dto/pagination.dto';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { CreateGalleryDto, UpdateGalleryDto } from './dto/galleries.dto';

const media = (id: string) => `/api/v1/media/${id}`;

@Injectable()
export class GalleriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  create(user: AuthUser, dto: CreateGalleryDto) {
    return this.prisma.gallery.create({
      data: {
        ownerId: user.id,
        title: dto.title.trim(),
        description: dto.description,
        location: dto.location,
        eventDate: dto.eventDate ? new Date(dto.eventDate) : null,
        priceKes: dto.priceKes ?? this.config.get('DEFAULT_PHOTO_PRICE_KES', { infer: true }),
      },
    });
  }

  private async owned(user: AuthUser, id: string) {
    const g = await this.prisma.gallery.findUnique({ where: { id } });
    if (!g) throw new NotFoundException('Gallery not found');
    if (g.ownerId !== user.id) throw new ForbiddenException();
    return g;
  }

  async update(user: AuthUser, id: string, dto: UpdateGalleryDto) {
    await this.owned(user, id);
    return this.prisma.gallery.update({ where: { id }, data: dto });
  }

  async mine(user: AuthUser, q: CursorPageDto) {
    const rows = await this.prisma.gallery.findMany({
      where: { ownerId: user.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      include: { _count: { select: { photos: true } } },
    });
    return pageOf(rows, q.limit);
  }

  async byCreator(handle: string, q: CursorPageDto) {
    const rows = await this.prisma.gallery.findMany({
      where: { isPublished: true, owner: { handle: handle.toLowerCase(), status: 'ACTIVE' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      include: { _count: { select: { photos: true } } },
    });
    return pageOf(rows, q.limit);
  }

  /** Public gallery view: protected thumbnails only; `unlocked` tells the client what the viewer already owns. */
  async detail(id: string, viewer?: AuthUser) {
    const g = await this.prisma.gallery.findUnique({
      where: { id },
      include: {
        owner: { select: { handle: true, displayName: true, verified: true } },
        photos: {
          where: { status: 'ACTIVE' },
          orderBy: { sortOrder: 'asc' },
          select: { id: true, thumbAssetId: true, priceKes: true },
        },
      },
    });
    if (!g || (!g.isPublished && g.ownerId !== viewer?.id)) {
      throw new NotFoundException('Gallery not found');
    }

    const isOwner = viewer?.id === g.ownerId;
    const owned =
      viewer && !isOwner
        ? new Set(
            (
              await this.prisma.photoPurchase.findMany({
                where: { userId: viewer.id, photoId: { in: g.photos.map((p) => p.id) } },
                select: { photoId: true },
              })
            ).map((x) => x.photoId),
          )
        : new Set<string>();

    return {
      id: g.id,
      title: g.title,
      description: g.description,
      location: g.location,
      eventDate: g.eventDate,
      priceKes: g.priceKes,
      isPublished: g.isPublished,
      owner: g.owner,
      photos: g.photos.map((p) => ({
        id: p.id,
        thumbnailUrl: media(p.thumbAssetId),
        priceKes: p.priceKes,
        unlocked: isOwner || owned.has(p.id),
      })),
    };
  }

  async addPhotos(user: AuthUser, galleryId: string, files: Express.Multer.File[]) {
    const g = await this.owned(user, galleryId);
    if (!files?.length) throw new BadRequestException('No files uploaded');

    const created: string[] = [];
    for (const f of files) {
      const { original, thumb } = await this.storage.saveGalleryPhoto(f.buffer);
      try {
        const photo = await this.prisma.$transaction(async (tx) => {
          const o = await tx.mediaAsset.create({
            data: {
              ownerId: user.id,
              kind: 'PHOTO_ORIGINAL',
              storageKey: original.key,
              mime: original.mime,
              width: original.width,
              height: original.height,
              bytes: original.bytes,
            },
          });
          const t = await tx.mediaAsset.create({
            data: {
              ownerId: user.id,
              kind: 'PHOTO_THUMB',
              storageKey: thumb.key,
              mime: thumb.mime,
              width: thumb.width,
              height: thumb.height,
              bytes: thumb.bytes,
            },
          });
          // Owner is implied by gallery.ownerId (verified via `owned()` above).
          return tx.photo.create({
            data: {
              galleryId,
              originalAssetId: o.id,
              thumbAssetId: t.id,
              priceKes: g.priceKes,
              // Only mark ACTIVE once the pipeline (thumbnail/watermark) is done;
              // if saving is synchronous, flip to ACTIVE here. Otherwise leave PROCESSING.
              status: 'ACTIVE',
            },
          });
        });
        created.push(photo.id);
      } catch (e) {
        await Promise.all([this.storage.remove(original.key), this.storage.remove(thumb.key)]);
        throw e;
      }
    }
    return { uploaded: created.length, photoIds: created };
  }

  /** Photos the user purchased (private; never public unless the user shares). */
  async myPhotos(user: AuthUser, q: CursorPageDto) {
    const rows = await this.prisma.photoPurchase.findMany({
      where: { userId: user.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      include: {
        photo: {
          select: {
            id: true,
            thumbAssetId: true,
            gallery: {
              select: {
                id: true,
                title: true,
                owner: { select: { handle: true, displayName: true } },
              },
            },
          },
        },
      },
    });
    const { items, nextCursor } = pageOf(rows, q.limit);
    return {
      items: items.map((r) => ({
        id: r.id,
        purchasedAt: r.createdAt,
        photoId: r.photo.id,
        thumbnailUrl: media(r.photo.thumbAssetId),
        downloadUrl: `/api/v1/photos/${r.photo.id}/download`,
        gallery: { id: r.photo.gallery.id, title: r.photo.gallery.title },
        photographer: r.photo.gallery.owner,
      })),
      nextCursor,
    };
  }

  /** Authorises and returns the private original stream. Owner or verified purchaser only. */
  async originalFor(user: AuthUser, photoId: string) {
    const p = await this.prisma.photo.findUnique({
      where: { id: photoId },
      select: {
        id: true,
        originalAssetId: true,
        gallery: { select: { ownerId: true } },
      },
    });
    if (!p) throw new NotFoundException();

    const isOwner = p.gallery.ownerId === user.id;
    const allowed =
      isOwner ||
      !!(await this.prisma.photoPurchase.findUnique({
        where: { userId_photoId: { userId: user.id, photoId } },
        select: { id: true },
      }));

    if (!allowed) throw new ForbiddenException('Purchase this photo to download it');

    const asset = await this.prisma.mediaAsset.findUniqueOrThrow({
      where: { id: p.originalAssetId },
    });
    return { stream: this.storage.stream(asset.storageKey), mime: asset.mime };
  }

  async publicAsset(id: string) {
    const a = await this.prisma.mediaAsset.findFirst({
      where: { id, kind: { in: ['POST_IMAGE', 'PHOTO_THUMB', 'AVATAR'] } },
    });
    if (!a) throw new NotFoundException();
    return { stream: this.storage.stream(a.storageKey), mime: a.mime };
  }
}