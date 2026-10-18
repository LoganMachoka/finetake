import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/types';
import { pageOf, CursorPageDto } from '../common/dto/pagination.dto';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGalleryDto, UpdateGalleryDto } from './dto/galleries.dto';
import {
  FinetakeCloudinaryService,
  FinetakeUploadResult,
} from 'src/shared/cloudinary/cloudinary.service';

const ACTIVE_OWNER = { status: 'ACTIVE', deletedAt: null } as const;

// Count only photos the client will actually receive.
const GALLERY_ROW_INCLUDE = {
  _count: { select: { photos: { where: { status: 'ACTIVE' } } } },
} satisfies Prisma.GalleryInclude;

// Each request buffers every file in RAM (Multer memoryStorage), so keep this low.
const MAX_FILES_PER_REQUEST = 10;
const UPLOAD_CONCURRENCY = 2; // photos in flight; each photo is 2 Cloudinary uploads

// -----------------------------------------------------------------------------
// Media format <-> MIME helpers
// -----------------------------------------------------------------------------

/**
 * Cloudinary's `format` (the value stored in `MediaAsset.mime`'s source)
 * mapped to the MIME type we persist. Covers every format the gallery
 * upload configs allow; falls back to `image/jpeg` for unknowns.
 */
const MIME_BY_FORMAT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
};

/** Stored MIME -> file extension for downloads. Reverse of the map above. */
const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

function mimeFromFormat(format: string | undefined | null): string {
  if (!format) return 'image/jpeg';
  return MIME_BY_FORMAT[format.toLowerCase()] ?? 'image/jpeg';
}

function extFromMime(mime: string): string | null {
  return EXT_BY_MIME[mime.toLowerCase()] ?? null;
}

@Injectable()
export class GalleriesService {
  private readonly logger = new Logger(GalleriesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: FinetakeCloudinaryService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  // ---------------------------------------------------------------------------
  // Galleries
  // ---------------------------------------------------------------------------

  create(user: AuthUser, dto: CreateGalleryDto) {
    return this.prisma.gallery.create({
      data: {
        ownerId: user.id,
        title: dto.title.trim(),
        description: dto.description,
        location: dto.location,
        eventDate: this.parseDate(dto.eventDate),
        priceKes: dto.priceKes ?? this.config.get('DEFAULT_PHOTO_PRICE_KES', { infer: true }),
      },
    });
  }

  async update(user: AuthUser, id: string, dto: UpdateGalleryDto) {
    await this.owned(user, id);

    // Explicit field mapping: never pass the DTO straight to Prisma.
    const data: Prisma.GalleryUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.location !== undefined) data.location = dto.location;
    if (dto.eventDate !== undefined) data.eventDate = this.parseDate(dto.eventDate);
    if (dto.priceKes !== undefined) data.priceKes = dto.priceKes;

    if (dto.isPublished !== undefined) {
      if (dto.isPublished) {
        const photos = await this.prisma.photo.count({
          where: { galleryId: id, status: 'ACTIVE' },
        });
        if (photos === 0) {
          throw new BadRequestException('Add at least one photo before publishing.');
        }
      }
      data.isPublished = dto.isPublished;
    }

    return this.prisma.gallery.update({ where: { id }, data });
  }

  async mine(user: AuthUser, q: CursorPageDto) {
    const rows = await this.prisma.gallery.findMany({
      where: { ownerId: user.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      include: GALLERY_ROW_INCLUDE,
    });
    return pageOf(rows, q.limit);
  }

  async byCreator(handle: string, q: CursorPageDto) {
    const rows = await this.prisma.gallery.findMany({
      where: { isPublished: true, owner: { handle: handle.toLowerCase(), ...ACTIVE_OWNER } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      include: GALLERY_ROW_INCLUDE,
    });
    return pageOf(rows, q.limit);
  }

  /** Public gallery view: protected thumbnails only; `unlocked` tells the client what the viewer already owns. */
  async detail(id: string, viewer?: AuthUser) {
    const g = await this.prisma.gallery.findUnique({
      where: { id },
      include: {
        owner: {
          select: { handle: true, displayName: true, verified: true, status: true, deletedAt: true },
        },
        photos: {
          where: { status: 'ACTIVE' },
          orderBy: { sortOrder: 'asc' },
          select: { id: true, thumbAssetId: true, priceKes: true },
        },
      },
    });

    const isOwner = !!g && viewer?.id === g.ownerId;
    const publiclyVisible =
      !!g && g.isPublished && g.owner.status === 'ACTIVE' && g.owner.deletedAt === null;

    if (!g || (!isOwner && !publiclyVisible)) {
      throw new NotFoundException('Gallery not found');
    }

    const [thumbs, owned] = await Promise.all([
      this.thumbUrls(g.photos.map((p) => p.thumbAssetId)),
      viewer && !isOwner
        ? this.prisma.photoPurchase
            .findMany({
              where: { userId: viewer.id, photoId: { in: g.photos.map((p) => p.id) } },
              select: { photoId: true },
            })
            .then((rows) => new Set(rows.map((x) => x.photoId)))
        : Promise.resolve(new Set<string>()),
    ]);

    return {
      id: g.id,
      title: g.title,
      description: g.description,
      location: g.location,
      eventDate: g.eventDate,
      priceKes: g.priceKes,
      isPublished: g.isPublished,
      owner: {
        handle: g.owner.handle,
        displayName: g.owner.displayName,
        verified: g.owner.verified,
      },
      photos: g.photos
        .filter((p) => thumbs.has(p.thumbAssetId))
        .map((p) => ({
          id: p.id,
          thumbnailUrl: thumbs.get(p.thumbAssetId)!,
          priceKes: p.priceKes,
          unlocked: isOwner || owned.has(p.id),
        })),
    };
  }

  // ---------------------------------------------------------------------------
  // Photos
  // ---------------------------------------------------------------------------

  /**
   * Partial success is allowed: photos that upload are kept, failures are reported
   * in `failed`. If nothing succeeds the request fails.
   */
  async addPhotos(user: AuthUser, galleryId: string, files: Express.Multer.File[]) {
    const g = await this.owned(user, galleryId);

    if (!files?.length) throw new BadRequestException('No files uploaded');
    if (files.length > MAX_FILES_PER_REQUEST) {
      throw new BadRequestException(`Upload at most ${MAX_FILES_PER_REQUEST} photos at a time.`);
    }

    const last = await this.prisma.photo.aggregate({
      where: { galleryId },
      _max: { sortOrder: true },
    });
    const baseOrder = (last._max.sortOrder ?? -1) + 1;

    const photoIds: string[] = [];
    const failed: { name: string; reason: string }[] = [];

    for (let i = 0; i < files.length; i += UPLOAD_CONCURRENCY) {
      const batch = files.slice(i, i + UPLOAD_CONCURRENCY);

      const results = await Promise.allSettled(
        batch.map((file, j) =>
          this.addOnePhoto(user.id, g.id, g.priceKes, baseOrder + i + j, file),
        ),
      );

      results.forEach((r, j) => {
        if (r.status === 'fulfilled') {
          photoIds.push(r.value);
          return;
        }
        if (!(r.reason instanceof HttpException)) {
          this.logger.error(
            `Photo ${batch[j].originalname} failed`,
            r.reason instanceof Error ? r.reason.stack : String(r.reason),
          );
        }
        failed.push({
          name: batch[j].originalname,
          reason: r.reason instanceof HttpException ? r.reason.message : 'Upload failed',
        });
      });
    }

    if (photoIds.length === 0) {
      throw new BadRequestException({ message: 'No photos could be uploaded.', failed });
    }

    return { uploaded: photoIds.length, photoIds, failed };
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
    const thumbs = await this.thumbUrls(items.map((r) => r.photo.thumbAssetId));

    return {
      items: items.map((r) => ({
        id: r.id,
        purchasedAt: r.createdAt,
        photoId: r.photo.id,
        thumbnailUrl: thumbs.get(r.photo.thumbAssetId) ?? '',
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
      select: { id: true, originalAssetId: true, gallery: { select: { ownerId: true } } },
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
      select: { storageKey: true, mime: true },
    });

    const ext = extFromMime(asset.mime);
    if (!ext) throw new InternalServerErrorException('Unsupported stored image type');

    return {
      stream: await this.cloudinary.streamAuthenticated(asset.storageKey, ext),
      mime: asset.mime,
      filename: `finetake-${photoId}.${ext}`,
    };
  }

  /**
   * Public image URL for the legacy `/media/:id` route (302 redirect to Cloudinary).
   * New responses already carry direct URLs, so remove this if nothing calls it.
   */
  async publicAssetUrl(id: string) {
    const a = await this.prisma.mediaAsset.findFirst({
      where: { id, kind: { in: ['POST_IMAGE', 'PHOTO_THUMB', 'AVATAR'] } },
      select: { storageKey: true },
    });
    if (!a) throw new NotFoundException();
    return this.cloudinary.getPublicImageUrl(a.storageKey);
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private async owned(user: AuthUser, id: string) {
    const g = await this.prisma.gallery.findUnique({ where: { id } });
    if (!g) throw new NotFoundException('Gallery not found');
    if (g.ownerId !== user.id) throw new ForbiddenException();
    return g;
  }

  private parseDate(value?: string | null): Date | null {
    if (!value) return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) throw new BadRequestException('Invalid event date.');
    return d;
  }

  /** assetId -> public (watermarked) Cloudinary URL. Thumbs are already resized at upload. */
  private async thumbUrls(assetIds: string[]): Promise<Map<string, string>> {
    if (assetIds.length === 0) return new Map();

    const rows = await this.prisma.mediaAsset.findMany({
      where: { id: { in: assetIds }, kind: 'PHOTO_THUMB' },
      select: { id: true, storageKey: true },
    });

    return new Map(rows.map((r) => [r.id, this.cloudinary.getPublicImageUrl(r.storageKey)]));
  }

  /** Uploads original + preview, persists them, and removes the uploads if the DB write fails. */
  private async addOnePhoto(
    userId: string,
    galleryId: string,
    priceKes: number,
    sortOrder: number,
    file: Express.Multer.File,
  ): Promise<string> {
    const { original, thumb } = await this.cloudinary.uploadGalleryPhoto(file);

    const assetData = (r: FinetakeUploadResult, kind: 'PHOTO_ORIGINAL' | 'PHOTO_THUMB') => {
      if (!r.width || !r.height) {
        throw new InternalServerErrorException('Image upload returned incomplete metadata.');
      }
      const publicId = r.publicId ?? (r as any).public_id;

      if (typeof publicId !== 'string' || !publicId.trim()) {
        throw new InternalServerErrorException(
          'Cloudinary upload result is missing publicId.',
        );
      }
      
      return {
        ownerId: userId,
        kind,
        storageKey: publicId,
        mime: mimeFromFormat(r.format),
        width: r.width,
        height: r.height,
        bytes: r.bytes,
      };
    };

    try {
      const photo = await this.prisma.$transaction(async (tx) => {
        const o = await tx.mediaAsset.create({ data: assetData(original, 'PHOTO_ORIGINAL') });
        const t = await tx.mediaAsset.create({ data: assetData(thumb, 'PHOTO_THUMB') });

        // Owner is implied by gallery.ownerId (verified in addPhotos via owned()).
        return tx.photo.create({
          data: {
            galleryId,
            originalAssetId: o.id,
            thumbAssetId: t.id,
            priceKes,
            sortOrder,
            // Uploads are synchronous, so the photo is ready immediately.
            status: 'ACTIVE',
          },
        });
      });

      return photo.id;
    } catch (error) {
      // Originals are uploaded as `authenticated` (private), thumbs as `upload` (public),
      // so the type must match at destroy time or Cloudinary reports `not found` and the
      // asset is silently orphaned.
      await Promise.allSettled([
        this.cloudinary.deleteMedia(original.publicId, 'image', 'authenticated'),
        this.cloudinary.deleteMedia(thumb.publicId, 'image', 'upload'),
      ]);
      throw error;
    }
  }
}