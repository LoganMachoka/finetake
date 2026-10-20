import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, Story } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import {
  FinetakeCloudinaryService,
  FinetakeUploadType,
} from "../shared/cloudinary/cloudinary.service";

const STORY_DURATION_MS = 24 * 60 * 60 * 1000;
const STORY_UPLOAD_TYPE = FinetakeUploadType.STORY_MEDIA;

function normalizeResourceType(
  value: string | null | undefined
): "image" | "video" | "raw" {
  if (value === "video" || value === "raw") {
    return value;
  }

  return "image";
}

const STORY_AUTHOR_SELECT = {
  id: true,
  handle: true,
  displayName: true,
  avatarAsset: {
    select: {
      id: true,
      storageKey: true,
    },
  },
} satisfies Prisma.UserSelect;

@Injectable()
export class StoriesService {
  private readonly logger = new Logger(StoriesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: FinetakeCloudinaryService
  ) {}

  /**
   * Create a story.
   * The uploaded MediaAsset must belong to the authenticated user.
   */
  async createStory(
    userId: string,
    file: Express.Multer.File,
    caption?: string
  ) {
    if (!userId) {
      throw new ForbiddenException("Authentication is required.");
    }

    if (!file) {
      throw new BadRequestException("A story image or video is required.");
    }

    const normalizedCaption = caption?.trim() || null;

    if (normalizedCaption && normalizedCaption.length > 500) {
      throw new BadRequestException(
        "Story captions cannot exceed 500 characters."
      );
    }

    let uploaded: Awaited<
      ReturnType<FinetakeCloudinaryService["uploadMedia"]>
    > | null = null;

    let assetId: string | null = null;

    try {
      uploaded = await this.cloudinary.uploadMedia(file, STORY_UPLOAD_TYPE);

      const asset = await this.prisma.mediaAsset.create({
        data: {
          ownerId: userId,
          kind: file.mimetype.startsWith("video/")
            ? "STORY_VIDEO"
            : "STORY_IMAGE",
          storageKey: uploaded.public_id,
          storageProvider: "CLOUDINARY",
          resourceType: normalizeResourceType(uploaded.resource_type),
          deliveryType: "upload",
          mime: file.mimetype,
          width: uploaded.width ?? null,
          height: uploaded.height ?? null,
          bytes: uploaded.bytes ?? file.size,
        },
      });

      assetId = asset.id;

      const story = await this.prisma.story.create({
        data: {
          authorId: userId,
          assetId: asset.id,
          caption: normalizedCaption,
          expiresAt: new Date(Date.now() + STORY_DURATION_MS),
        },
        include: {
          author: {
            select: STORY_AUTHOR_SELECT,
          },
          asset: true,
          _count: {
            select: {
              views: true,
            },
          },
        },
      });

      return this.serializeStory(story);
    } catch (error) {
      // Roll back any database asset and uploaded Cloudinary media
      // if story creation fails.
      if (assetId) {
        try {
          await this.prisma.mediaAsset.deleteMany({
            where: {
              id: assetId,
              ownerId: userId,
            },
          });
        } catch (cleanupError) {
          this.logger.error(
            `Failed to clean up story asset ${assetId}`,
            cleanupError instanceof Error
              ? cleanupError.stack
              : String(cleanupError)
          );
        }
      }

      if (uploaded?.public_id) {
        try {
          await this.cloudinary.deleteMedia(
            uploaded.public_id,
            normalizeResourceType(uploaded.resource_type),
            "upload"
          );
        } catch (cleanupError) {
          this.logger.error(
            `Failed to clean up uploaded story media ${uploaded.public_id}`,
            cleanupError instanceof Error
              ? cleanupError.stack
              : String(cleanupError)
          );
        }
      }

      throw error;
    }
  }

  /**
   * Return active stories grouped by author.
   * Expired and soft-deleted stories are never returned.
   */
  async getFeed(userId?: string) {
    const now = new Date();

    const stories = await this.prisma.story.findMany({
      where: {
        expiresAt: {
          gt: now,
        },
        deletedAt: null,
      },
      include: {
        author: {
          select: STORY_AUTHOR_SELECT,
        },
        asset: true,
        _count: {
          select: {
            views: true,
          },
        },
        ...(userId
          ? {
              views: {
                where: {
                  viewerId: userId,
                },
                select: {
                  id: true,
                },
                take: 1,
              },
            }
          : {}),
      },
      orderBy: {
        createdAt: "asc",
      },
    });

    const grouped = new Map<
      string,
      {
        author: ReturnType<StoriesService["serializeAuthor"]>;
        stories: ReturnType<StoriesService["serializeStory"]>[];
        latestStoryAt: Date;
      }
    >();

    for (const story of stories) {
      const authorId = story.authorId;
      const existing = grouped.get(authorId);

      const serialized = this.serializeStory(story, userId);

      if (existing) {
        existing.stories.push(serialized);

        if (story.createdAt > existing.latestStoryAt) {
          existing.latestStoryAt = story.createdAt;
        }
      } else {
        grouped.set(authorId, {
          author: this.serializeAuthor(story.author),
          stories: [serialized],
          latestStoryAt: story.createdAt,
        });
      }
    }

    return Array.from(grouped.values()).sort(
      (a, b) => b.latestStoryAt.getTime() - a.latestStoryAt.getTime()
    );
  }

  /**
   * Return the authenticated user's active stories.
   */
  async getMyStories(userId: string) {
    return this.prisma.story
      .findMany({
        where: {
          authorId: userId,
          expiresAt: {
            gt: new Date(),
          },
          deletedAt: null,
        },
        include: {
          author: {
            select: STORY_AUTHOR_SELECT,
          },
          asset: true,
          _count: {
            select: {
              views: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      })
      .then((stories) => stories.map((story) => this.serializeStory(story)));
  }

  /**
   * Return a single active story.
   */
  async getStory(storyId: string, viewerId?: string) {
    const story = await this.prisma.story.findFirst({
      where: {
        id: storyId,
        expiresAt: {
          gt: new Date(),
        },
        deletedAt: null,
      },
      include: {
        author: {
          select: STORY_AUTHOR_SELECT,
        },
        asset: true,
        _count: {
          select: {
            views: true,
          },
        },
        ...(viewerId
          ? {
              views: {
                where: {
                  viewerId,
                },
                select: {
                  id: true,
                },
                take: 1,
              },
            }
          : {}),
      },
    });

    if (!story) {
      throw new NotFoundException("Story not found or has expired.");
    }

    return this.serializeStory(story, viewerId);
  }

  /**
   * Record a view once per viewer per story.
   * The database composite unique constraint prevents duplicate views.
   */
  async recordView(storyId: string, viewerId: string) {
    const story = await this.prisma.story.findFirst({
      where: {
        id: storyId,
        expiresAt: {
          gt: new Date(),
        },
        deletedAt: null,
      },
      select: {
        id: true,
        authorId: true,
      },
    });

    if (!story) {
      throw new NotFoundException("Story not found or has expired.");
    }

    if (story.authorId === viewerId) {
      return {
        success: true,
        viewed: false,
        message: "You cannot count a view on your own story.",
      };
    }

    await this.prisma.storyView.upsert({
      where: {
        storyId_viewerId: {
          storyId,
          viewerId,
        },
      },
      create: {
        storyId,
        viewerId,
      },
      update: {},
    });

    return {
      success: true,
      viewed: true,
    };
  }

  /**
   * Only the story owner or an administrator can view the viewer list.
   */
  async getStoryViews(storyId: string, requesterId: string) {
    const story = await this.prisma.story.findFirst({
      where: {
        id: storyId,
        deletedAt: null,
      },
      select: {
        id: true,
        authorId: true,
        expiresAt: true,
      },
    });

    if (!story) {
      throw new NotFoundException("Story not found.");
    }

    if (story.authorId !== requesterId) {
      throw new ForbiddenException(
        "Only the story owner can view the viewer list."
      );
    }

    return this.prisma.storyView.findMany({
      where: {
        storyId,
      },
      orderBy: {
        viewedAt: "desc",
      },
      select: {
        id: true,
        viewedAt: true,
        viewerId: true,
      },
    });
  }

  /**
   * Soft-delete a story. Only its owner or an administrator can delete it.
   */
  async deleteStory(storyId: string, requesterId: string, isAdmin = false) {
    const story = await this.prisma.story.findFirst({
      where: {
        id: storyId,
        deletedAt: null,
      },
      include: {
        asset: true,
      },
    });

    if (!story) {
      throw new NotFoundException("Story not found.");
    }

    if (story.authorId !== requesterId && !isAdmin) {
      throw new ForbiddenException("You can only delete your own stories.");
    }

    await this.prisma.story.update({
      where: {
        id: storyId,
      },
      data: {
        deletedAt: new Date(),
      },
    });

    return {
      success: true,
      message: "Story deleted successfully.",
    };
  }

  /**
   * Permanently remove expired stories and their unreferenced media.
   * Run this method from a scheduled job.
   */
  async cleanupExpiredStories() {
    const expired = await this.prisma.story.findMany({
      where: {
        OR: [
          {
            expiresAt: {
              lte: new Date(),
            },
          },
          {
            deletedAt: {
              not: null,
            },
          },
        ],
      },
      select: {
        id: true,
        assetId: true,
      },
    });

    let removed = 0;

    for (const story of expired) {
      try {
        await this.prisma.$transaction(async (tx) => {
          await tx.storyView.deleteMany({
            where: {
              storyId: story.id,
            },
          });

          await tx.story.delete({
            where: {
              id: story.id,
            },
          });
        });

        removed++;

        // Do not delete media that is still referenced elsewhere.
        const remainingReferences = await this.prisma.story.count({
          where: {
            assetId: story.assetId,
          },
        });

        if (remainingReferences === 0) {
          const asset = await this.prisma.mediaAsset.findUnique({
            where: {
              id: story.assetId,
            },
          });

          if (asset) {
            const otherReferences = await this.prisma.postMedia.count({
              where: {
                assetId: asset.id,
              },
            });

            if (otherReferences === 0) {
              try {
                await this.cloudinary.deleteMedia(
                  asset.storageKey,
                  normalizeResourceType(asset.resourceType) ?? "image",
                  asset.deliveryType === "authenticated"
                    ? "authenticated"
                    : asset.deliveryType === "private"
                    ? "private"
                    : "upload"
                );
              } catch (error) {
                this.logger.warn(
                  `Cloudinary cleanup failed for story asset ${asset.id}: ${
                    error instanceof Error ? error.message : String(error)
                  }`
                );
              }

              await this.prisma.mediaAsset.deleteMany({
                where: {
                  id: asset.id,
                  ownerId: asset.ownerId,
                },
              });
            }
          }
        }
      } catch (error) {
        this.logger.error(
          `Failed to clean up expired story ${story.id}`,
          error instanceof Error ? error.stack : String(error)
        );
      }
    }

    return {
      scanned: expired.length,
      removed,
    };
  }

  private serializeAuthor(author: any) {
    if (!author) return null;

    return {
      id: author.id,
      handle: author.handle ?? null,
      displayName: author.displayName ?? null,
      avatarUrl: author.avatarAsset?.storageKey
        ? this.cloudinary.getPublicImageUrl(author.avatarAsset.storageKey)
        : null,
    };
  }

  private serializeStory(story: any, viewerId?: string) {
    const asset = story.asset;

    const mediaUrl = asset?.storageKey
      ? this.cloudinary.getPublicImageUrl(asset.storageKey)
      : null;

    return {
      id: story.id,
      authorId: story.authorId,
      author: this.serializeAuthor(story.author),
      caption: story.caption,
      createdAt: story.createdAt,
      expiresAt: story.expiresAt,
      media: asset
        ? {
            id: asset.id,
            url: mediaUrl,
            mime: asset.mime,
            resourceType: asset.resourceType,
            width: asset.width,
            height: asset.height,
            bytes: asset.bytes,
          }
        : null,
      viewCount: story._count?.views ?? 0,
      viewed: viewerId ? Boolean(story.views?.length) : false,
    };
  }
}