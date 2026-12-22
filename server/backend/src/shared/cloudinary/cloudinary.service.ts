/* eslint-disable prettier/prettier */

import {
  BadRequestException,
  Injectable,
  Logger,
  InternalServerErrorException,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  v2 as cloudinary,
  type UploadApiOptions,
  type UploadApiResponse,
} from "cloudinary";
import { randomUUID } from "node:crypto";
import { extname } from "node:path";
import { Readable } from "node:stream";
import type { Express } from "express";
import { AssetKind } from "@prisma/client";

export enum FinetakeUploadType {
  PROFILE_IMAGE = "profile_image",
  COMMUNITY_POST_IMAGE = "community_post_image",
  COMMUNITY_POST_VIDEO = "community_post_video",
  PORTFOLIO_IMAGE = "portfolio_image",
  EVENT_COVER = "event_cover",
  EVENT_PHOTO = "event_photo",
  EDITING_BEFORE = "editing_before",
  EDITING_AFTER = "editing_after",
  STUDIO_COVER = "studio_cover",
  STORY_MEDIA = "story_media",
  RESOURCE_FILE = "resource_file",
  GALLERY_PHOTO_ORIGINAL = "gallery_photo_original",
  GALLERY_PHOTO_THUMB = "gallery_photo_thumb",
}

export interface FinetakeUploadConfig {
  uploadType: FinetakeUploadType;
  maxSizeBytes: number;
  allowedFormats: string[];
  folder: string;
  resourceType: "image" | "video" | "raw";
  transformations?: Record<string, string | number>;
  /**
   * Cloudinary delivery type. Defaults to `'upload'` (public, CDN-delivered).
   * Use `'authenticated'` for private assets that must be signed to fetch —
   * e.g. purchased gallery originals.
   */
  type?: "upload" | "authenticated" | "private";
}

export interface FinetakeUploadResult extends UploadApiResponse {
  folder: string;
  uploadType: FinetakeUploadType;
  type: "upload" | "authenticated" | "private";
}

@Injectable()
export class FinetakeCloudinaryService implements OnModuleInit {
  private readonly logger = new Logger(FinetakeCloudinaryService.name);

  constructor(private readonly configService: ConfigService) {}

  onModuleInit(): void {
    const cloudName = this.configService.get<string>("CLOUDINARY_CLOUD_NAME");
    const apiKey = this.configService.get<string>("CLOUDINARY_API_KEY");
    const apiSecret = this.configService.get<string>("CLOUDINARY_API_SECRET");

    if (!cloudName || !apiKey || !apiSecret) {
      throw new Error(
        "Cloudinary configuration is incomplete. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET."
      );
    }

    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });

    this.logger.log("Finetake Cloudinary service initialized");
  }

  private getUploadConfig(
    uploadType: FinetakeUploadType
  ): FinetakeUploadConfig {
    const configs: Record<FinetakeUploadType, FinetakeUploadConfig> = {
      [FinetakeUploadType.STORY_MEDIA]: {
        uploadType,
        maxSizeBytes: 20 * 1024 * 1024,
        allowedFormats: [
          "jpg",
          "jpeg",
          "png",
          "webp",
          "avif",
          "mp4",
          "mov",
          "webm",
        ],
        folder: "finetake/stories",
        resourceType: "image",
        transformations: {
          width: 1920,
          height: 1920,
          crop: "limit",
          quality: "auto",
          fetch_format: "auto",
        },
      },

      [FinetakeUploadType.PROFILE_IMAGE]: {
        uploadType,
        maxSizeBytes: 2 * 1024 * 1024,
        allowedFormats: ["jpg", "jpeg", "png", "webp"],
        folder: "finetake/users/profiles",
        resourceType: "image",
        transformations: {
          width: 400,
          height: 400,
          crop: "fill",
          gravity: "face",
          quality: "auto",
          fetch_format: "auto",
        },
      },

      [FinetakeUploadType.COMMUNITY_POST_IMAGE]: {
        uploadType,
        maxSizeBytes: 10 * 1024 * 1024,
        allowedFormats: ["jpg", "jpeg", "png", "webp", "avif"],
        folder: "finetake/community/posts",
        resourceType: "image",
        transformations: {
          width: 1600,
          height: 1600,
          crop: "limit",
          quality: "auto",
          fetch_format: "auto",
        },
      },

      [FinetakeUploadType.COMMUNITY_POST_VIDEO]: {
        uploadType,
        maxSizeBytes: 100 * 1024 * 1024,
        allowedFormats: ["mp4", "mov", "webm"],
        folder: "finetake/community/videos",
        resourceType: "video",
      },

      [FinetakeUploadType.PORTFOLIO_IMAGE]: {
        uploadType,
        maxSizeBytes: 15 * 1024 * 1024,
        allowedFormats: ["jpg", "jpeg", "png", "webp", "avif"],
        folder: "finetake/creators/portfolios",
        resourceType: "image",
        transformations: {
          width: 2400,
          height: 2400,
          crop: "limit",
          quality: "auto",
          fetch_format: "auto",
        },
      },

      [FinetakeUploadType.EVENT_COVER]: {
        uploadType,
        maxSizeBytes: 10 * 1024 * 1024,
        allowedFormats: ["jpg", "jpeg", "png", "webp"],
        folder: "finetake/events/covers",
        resourceType: "image",
        transformations: {
          width: 2000,
          height: 900,
          crop: "fill",
          gravity: "auto",
          quality: "auto",
          fetch_format: "auto",
        },
      },

      [FinetakeUploadType.EVENT_PHOTO]: {
        uploadType,
        maxSizeBytes: 20 * 1024 * 1024,
        allowedFormats: ["jpg", "jpeg", "png", "webp"],
        folder: "finetake/events/photos",
        resourceType: "image",
        transformations: {
          width: 3000,
          height: 3000,
          crop: "limit",
          quality: "auto",
          fetch_format: "auto",
        },
      },

      [FinetakeUploadType.EDITING_BEFORE]: {
        uploadType,
        maxSizeBytes: 20 * 1024 * 1024,
        allowedFormats: ["jpg", "jpeg", "png", "webp"],
        folder: "finetake/editing/before",
        resourceType: "image",
        transformations: {
          width: 2400,
          height: 2400,
          crop: "limit",
          quality: "auto",
          fetch_format: "auto",
        },
      },

      [FinetakeUploadType.EDITING_AFTER]: {
        uploadType,
        maxSizeBytes: 20 * 1024 * 1024,
        allowedFormats: ["jpg", "jpeg", "png", "webp"],
        folder: "finetake/editing/after",
        resourceType: "image",
        transformations: {
          width: 2400,
          height: 2400,
          crop: "limit",
          quality: "auto",
          fetch_format: "auto",
        },
      },

      [FinetakeUploadType.STUDIO_COVER]: {
        uploadType,
        maxSizeBytes: 10 * 1024 * 1024,
        allowedFormats: ["jpg", "jpeg", "png", "webp"],
        folder: "finetake/studios/covers",
        resourceType: "image",
        transformations: {
          width: 2000,
          height: 1000,
          crop: "fill",
          gravity: "auto",
          quality: "auto",
          fetch_format: "auto",
        },
      },

      [FinetakeUploadType.RESOURCE_FILE]: {
        uploadType,
        maxSizeBytes: 25 * 1024 * 1024,
        allowedFormats: ["pdf", "doc", "docx", "ppt", "pptx", "zip"],
        folder: "finetake/resources",
        resourceType: "raw",
      },

      // Private originals for paid galleries. `type: 'authenticated'` means
      // Cloudinary will not serve the asset without a signed URL — required
      // for `streamAuthenticated` to work.
      [FinetakeUploadType.GALLERY_PHOTO_ORIGINAL]: {
        uploadType,
        maxSizeBytes: 25 * 1024 * 1024,
        allowedFormats: ["jpg", "jpeg", "png", "webp", "avif"],
        folder: "finetake/galleries/originals",
        resourceType: "image",
        type: "authenticated",
        transformations: {
          width: 3000,
          height: 3000,
          crop: "limit",
          quality: "auto",
          fetch_format: "auto",
        },
      },

      // Public preview shown on the gallery grid. No watermark configured
      // here — add an `overlay` transformation if you need one.
      [FinetakeUploadType.GALLERY_PHOTO_THUMB]: {
        uploadType,
        maxSizeBytes: 25 * 1024 * 1024,
        allowedFormats: ["jpg", "jpeg", "png", "webp", "avif"],
        folder: "finetake/galleries/thumbs",
        resourceType: "image",
        type: "authenticated",
        transformations: {
          width: 600,
          height: 600,
          crop: "fill",
          gravity: "auto",
          quality: "auto",
          fetch_format: "auto",
        },
      },
    };

    const config = configs[uploadType];

    if (!config) {
      throw new BadRequestException("Unsupported upload type");
    }

    return config;
  }

  private validateFile(
    file: Express.Multer.File,
    config: FinetakeUploadConfig
  ): void {
    if (!file?.buffer || file.size <= 0) {
      throw new BadRequestException("No valid file provided");
    }

    if (file.size > config.maxSizeBytes) {
      throw new BadRequestException(
        `File exceeds the ${Math.floor(
          config.maxSizeBytes / (1024 * 1024)
        )} MB limit for ${config.uploadType}`
      );
    }

    const extension = extname(file.originalname).replace(".", "").toLowerCase();

    if (!config.allowedFormats.includes(extension)) {
      throw new BadRequestException(
        `Unsupported file extension. Allowed formats: ${config.allowedFormats.join(
          ", "
        )}`
      );
    }

    const mimeByExtension: Record<string, string[]> = {
      jpg: ["image/jpeg"],
      jpeg: ["image/jpeg"],
      png: ["image/png"],
      webp: ["image/webp"],
      avif: ["image/avif"],
      mp4: ["video/mp4"],
      mov: ["video/quicktime", "video/x-quicktime"],
      webm: ["video/webm"],
      pdf: ["application/pdf"],
      doc: ["application/msword"],
      docx: [
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ],
      ppt: ["application/vnd.ms-powerpoint"],
      pptx: [
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      ],
      zip: ["application/zip", "application/x-zip-compressed"],
    };

    const acceptedMimeTypes = mimeByExtension[extension];

    if (!acceptedMimeTypes || !acceptedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        "File extension and MIME type do not match an allowed format"
      );
    }

    if (
      config.resourceType === "image" &&
      !file.mimetype.startsWith("image/")
    ) {
      throw new BadRequestException(
        "Only image files are allowed for this upload"
      );
    }

    if (
      config.resourceType === "video" &&
      !file.mimetype.startsWith("video/")
    ) {
      throw new BadRequestException(
        "Only video files are allowed for this upload"
      );
    }
  }

  /**
   * Builds a Cloudinary delivery URL for a stored image `public_id`.
   * When `width` is provided, a `c_limit` resize with `q_auto`/`f_auto`
   * is inserted, mirroring the upload-time transformations.
   *
   * Synchronous — safe to call from serializers in a loop.
   */
  getPublicImageUrl(publicId: string, width?: number): string {
    if (!publicId) {
      throw new BadRequestException("A media identifier is required.");
    }

    return cloudinary.url(publicId, {
      resource_type: "image",
      type: "upload",
      secure: true,
      ...(width
        ? {
            transformation: [
              {
                width,
                crop: "limit",
                quality: "auto",
                fetch_format: "auto",
              },
            ],
          }
        : {}),
    });
  }

  getPublicMediaUrl(
    publicId: string,
    resourceType: "image" | "video" | "raw" = "image"
  ): string {
    if (!publicId) {
      throw new BadRequestException("A media identifier is required.");
    }

    return cloudinary.url(publicId, {
      resource_type: resourceType,
      type: "upload",
      secure: true,
    });
  }

  /**
   * Streams an authenticated (private) Cloudinary image back to the caller.
   *
   * Only call after your own authorization check — this method does not verify
   * that the caller owns or purchased the asset. It signs a short-lived
   * authenticated delivery URL and pipes the response body.
   */
  async streamAuthenticated(publicId: string, ext: string): Promise<Readable> {
    if (!publicId || !publicId.startsWith("finetake/")) {
      throw new BadRequestException("Invalid Finetake media identifier");
    }

    const url = cloudinary.utils.private_download_url(publicId, ext, {
      resource_type: "image",
      type: "authenticated",
      expires_at: Math.floor(Date.now() / 1000) + 5 * 60, // 5 minutes
      attachment: false,
    });

    const res = await fetch(url);
    if (!res.ok || !res.body) {
      this.logger.error(
        `Authenticated stream failed for ${publicId}: HTTP ${res.status}`
      );
      throw new InternalServerErrorException("Unable to stream media");
    }

    // `fetch` returns a WHATWG ReadableStream; convert it to a Node Readable
    // so Nest/Express can pipe it to the response.
    return Readable.fromWeb(res.body as any);
  }

  async uploadMedia(
    file: Express.Multer.File,
    uploadType: FinetakeUploadType
  ): Promise<FinetakeUploadResult> {
    const config = this.getUploadConfig(uploadType);

    if (config.resourceType === "raw") {
      throw new BadRequestException("Use uploadRaw for resource files");
    }

    const resourceType: "image" | "video" =
      uploadType === FinetakeUploadType.STORY_MEDIA
        ? file?.mimetype?.startsWith("video/")
          ? "video"
          : "image"
        : config.resourceType;

    const effectiveConfig: FinetakeUploadConfig = {
      ...config,
      resourceType,
    };

    this.validateFile(file, effectiveConfig);

    const transformations =
      uploadType === FinetakeUploadType.STORY_MEDIA && resourceType === "video"
        ? undefined
        : config.transformations;

    const options: UploadApiOptions = {
      folder: config.folder,
      resource_type: resourceType,
      allowed_formats: config.allowedFormats,
      unique_filename: true,
      overwrite: false,
      public_id: randomUUID(),
      ...(config.type ? { type: config.type } : {}),
      ...(transformations ? { transformation: transformations } : {}),
    };

    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        options,
        (error, result) => {
          if (error || !result) {
            this.logger.error(
              `Cloudinary media upload failed: ${
                error?.message ?? "Unknown error"
              }`
            );

            return reject(
              new InternalServerErrorException(
                "Unable to upload media. Please try again."
              )
            );
          }

          resolve({
            ...result,
            folder: config.folder,
            uploadType,
            type: (config.type ?? "upload") as
              | "upload"
              | "authenticated"
              | "private",
          } as FinetakeUploadResult & { type: string });
        }
      );

      stream.end(file.buffer);
    });
  }

  // async streamAuthenticatedThumbnail(
  //   publicId: string,
  //   extension: string,
  // ): Promise<Readable> {
  //   if (!publicId.startsWith('finetake/galleries/thumbs/')) {
  //     throw new BadRequestException('Invalid thumbnail asset');
  //   }

  //   const allowedExtensions = ['jpg', 'jpeg', 'png', 'webp', 'avif'];

  //   const ext = extension.toLowerCase().replace(/^\./, '');

  //   if (!allowedExtensions.includes(ext)) {
  //     throw new BadRequestException('Unsupported thumbnail format');
  //   }

  //   const signedUrl = cloudinary.utils.private_download_url(
  //     publicId,
  //     ext,
  //     {
  //       resource_type: 'image',
  //       type: 'authenticated',
  //       expires_at: Math.floor(Date.now() / 1000) + 300,
  //       attachment: false,
  //     },
  //   );

  //   const response = await fetch(signedUrl);

  //   if (!response.ok || !response.body) {
  //     throw new InternalServerErrorException(
  //       'Unable to retrieve thumbnail',
  //     );
  //   }

  //   return Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);
  // }

  async streamAuthenticatedThumbnail(
    publicId: string,
    extension: string
  ): Promise<Readable> {
    if (!publicId.startsWith("finetake/galleries/thumbs/")) {
      throw new BadRequestException("Invalid thumbnail asset");
    }

    const allowedExtensions = ["jpg", "jpeg", "png", "webp", "avif"];
    const ext = extension.toLowerCase().replace(/^\./, "");

    if (!allowedExtensions.includes(ext)) {
      throw new BadRequestException("Unsupported thumbnail format");
    }

    const signedUrl = cloudinary.utils.private_download_url(publicId, ext, {
      resource_type: "image",
      type: "authenticated",
      expires_at: Math.floor(Date.now() / 1000) + 300,
      attachment: false,
    });

    console.log("[CLOUDINARY THUMB REQUEST]", {
      publicId,
      extension: ext,
      resourceType: "image",
      deliveryType: "authenticated",
    });

    const response = await fetch(signedUrl);

    console.log("[CLOUDINARY THUMB RESPONSE]", {
      status: response.status,
      statusText: response.statusText,
      contentType: response.headers.get("content-type"),
    });

    if (!response.ok || !response.body) {
      const errorBody = await response.text().catch(() => "");

      console.error("[CLOUDINARY THUMB ERROR]", {
        status: response.status,
        statusText: response.statusText,
        body: errorBody.slice(0, 1000),
        publicId,
      });

      throw new InternalServerErrorException(
        `Cloudinary thumbnail retrieval failed (${response.status})`
      );
    }

    return Readable.fromWeb(
      response.body as import("node:stream/web").ReadableStream
    );
  }

  /**
   * Uploads a gallery photo twice: an authenticated (private) original and a
   * public, resized thumbnail. Both must succeed or neither is persisted by
   * the caller — see `GalleriesService.addOnePhoto`.
   */
  async uploadGalleryPhoto(
    file: Express.Multer.File
  ): Promise<{ original: FinetakeUploadResult; thumb: FinetakeUploadResult }> {
    const [original, thumb] = await Promise.all([
      this.uploadMedia(file, FinetakeUploadType.GALLERY_PHOTO_ORIGINAL),
      this.uploadMedia(file, FinetakeUploadType.GALLERY_PHOTO_THUMB),
    ]);

    return { original, thumb };
  }

  async uploadRaw(
    file: Express.Multer.File,
    uploadType: FinetakeUploadType
  ): Promise<FinetakeUploadResult> {
    const config = this.getUploadConfig(uploadType);

    if (config.resourceType !== "raw") {
      throw new BadRequestException(
        "uploadRaw only supports raw resource types"
      );
    }

    this.validateFile(file, config);

    const options: UploadApiOptions = {
      folder: config.folder,
      resource_type: "raw",
      allowed_formats: config.allowedFormats,
      unique_filename: true,
      overwrite: false,
      public_id: `${randomUUID()}${extname(file.originalname).toLowerCase()}`,
    };

    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        options,
        (error, result) => {
          if (error || !result) {
            this.logger.error(
              `Cloudinary raw upload failed: ${
                error?.message ?? "Unknown error"
              }`
            );

            return reject(
              new InternalServerErrorException(
                "Unable to upload resource file. Please try again."
              )
            );
          }

          resolve({
            ...result,
            folder: config.folder,
            uploadType,
            type: "upload",
          });
        }
      );

      stream.end(file.buffer);
    });
  }

  /**
   * Destroys a Cloudinary asset.
   *
   * `type` must match how the asset was uploaded: `'upload'` for public
   * assets, `'authenticated'` for private ones. Passing the wrong type
   * returns `not found` and silently orphans the asset.
   */
  async deleteMedia(
    publicId: string,
    resourceType: "image" | "video" | "raw" = "image",
    type: "upload" | "authenticated" | "private" = "upload"
  ): Promise<void> {
    if (!publicId || !publicId.startsWith("finetake/")) {
      throw new BadRequestException("Invalid Finetake media identifier");
    }

    try {
      const result = await cloudinary.uploader.destroy(publicId, {
        resource_type: resourceType,
        type,
        invalidate: true,
      });

      if (result.result !== "ok" && result.result !== "not found") {
        throw new Error("Cloudinary deletion was not successful");
      }
    } catch (error) {
      this.logger.error(
        `Cloudinary deletion failed for ${publicId}: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );

      throw new InternalServerErrorException("Unable to delete media");
    }
  }
}

/**
 * Maps the upload-intent enum (folder / transformations / resourceType)
 * to the storage-category enum written to MediaUploadAttempt.uploadType.
 *
 * Several upload intents collapse to the same AssetKind by design —
 * AssetKind describes *what the asset is used for*, not *how it was uploaded*.
 *
 * This function is exhaustive: adding a new FinetakeUploadType forces a
 * compile error here until a mapping is decided.
 */
export function toAssetKind(t: FinetakeUploadType): AssetKind {
  switch (t) {
    case FinetakeUploadType.PROFILE_IMAGE:
      return AssetKind.AVATAR;
    case FinetakeUploadType.COMMUNITY_POST_IMAGE:
      return AssetKind.POST_IMAGE;
    case FinetakeUploadType.COMMUNITY_POST_VIDEO:
      return AssetKind.STORY_VIDEO;
    case FinetakeUploadType.PORTFOLIO_IMAGE:
      return AssetKind.PORTFOLIO_IMAGE;
    case FinetakeUploadType.EVENT_COVER:
      return AssetKind.PROFILE_COVER;
    case FinetakeUploadType.EVENT_PHOTO:
      return AssetKind.PHOTO_ORIGINAL;
    case FinetakeUploadType.EDITING_BEFORE:
      return AssetKind.EDITING_BEFORE;
    case FinetakeUploadType.EDITING_AFTER:
      return AssetKind.EDITING_AFTER;
    case FinetakeUploadType.STUDIO_COVER:
      return AssetKind.STUDIO_IMAGE;
    case FinetakeUploadType.STORY_MEDIA:
      return AssetKind.STORY_IMAGE;
    case FinetakeUploadType.RESOURCE_FILE:
      return AssetKind.RESOURCE_FILE;
    case FinetakeUploadType.GALLERY_PHOTO_ORIGINAL:
      return AssetKind.PHOTO_ORIGINAL;
    case FinetakeUploadType.GALLERY_PHOTO_THUMB:
      return AssetKind.PHOTO_THUMB;
    default: {
      const _exhaustive: never = t;
      return _exhaustive;
    }
  }
}
