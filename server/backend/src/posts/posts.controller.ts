import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { memoryStorage } from "multer";
import { CurrentUser, Public } from "../common/decorators";
import { CursorPageDto } from "../common/dto/pagination.dto";
import { AuthUser } from "../common/types";
import {
  CreateCommentDto,
  CreatePostDto,
  FeedQueryDto,
  UpdateCommentDto,
  UpdatePostDto,
} from "./dto/posts.dto";
import { PostsService } from "./posts.service";
import { MAX_IMAGES_PER_POST } from "./posts.constants";

const MAX_POST_IMAGES = 10;
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

// Cheap early reject only (client-controlled header). Real content
// validation happens in FinetakeCloudinaryService (magic bytes).
const allowedImageMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

@ApiTags("Feed & Posts")
@ApiBearerAuth()
@Controller()
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Public()
  @Get("posts")
  @ApiOperation({
    summary: "Get the Finetake social feed with cursor pagination",
    description:
      "Sections: FOR_YOU, FOLLOWING, PHOTOGRAPHERS, EDITORS, STUDIOS, POPULAR.",
  })
  feed(@Query() q: FeedQueryDto, @CurrentUser() me?: AuthUser) {
    return this.posts.feed(me?.id, q);
  }

  @Get("me/saved")
  savedPosts(@CurrentUser() me: AuthUser, @Query() q: CursorPageDto) {
    return this.posts.savedPosts(me.id, q);
  }

  @Public()
  @Get("posts/:id")
  get(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me?: AuthUser) {
    return this.posts.get(id, me?.id);
  }

  @Post("posts")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: "Create a Finetake community post with up to 10 images",
  })
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["caption", "media"],
      properties: {
        caption: { type: "string", maxLength: 2200 },
        location: { type: "string", maxLength: 120 },
        cta: {
          type: "string",
          enum: [
            "NONE",
            "VIEW_GALLERY",
            "BOOK_PHOTOGRAPHER",
            "HIRE_EDITOR",
            "BUY_PHOTO",
            "ORDER_PRINT",
          ],
        },
        galleryId: { type: "string", format: "uuid" },
        media: {
          type: "array",
          minItems: 1,
          maxItems: MAX_POST_IMAGES,
          items: { type: "string", format: "binary" },
        },
      },
    },
  })
  @UseInterceptors(
    FilesInterceptor("media", MAX_POST_IMAGES, {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_SIZE, files: MAX_POST_IMAGES },
      fileFilter: (_req, file, callback) => {
        if (!allowedImageMimeTypes.has(file.mimetype)) {
          return callback(
            new BadRequestException(
              "Only JPEG, PNG and WebP images are accepted"
            ),
            false
          );
        }
        callback(null, true);
      },
    })
  )
  create(
    @CurrentUser() me: AuthUser,
    @Body() dto: CreatePostDto,
    @UploadedFiles() files?: Express.Multer.File[]
  ) {
    // Matches the Swagger contract (minItems: 1). Remove if text-only posts are allowed.
    if (!files?.length) {
      throw new BadRequestException("At least one image is required.");
    }
    return this.posts.create(me.id, dto, files);
  }

  @Patch("posts/:id")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: "Update an existing post",
    description:
      "Only the post owner or an authorized SUPER_ADMIN can update a post.",
  })
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        caption: { type: "string", maxLength: 2200 },
        location: { type: "string", maxLength: 120 },
        media: {
          type: "array",
          maxItems: MAX_POST_IMAGES,
          items: { type: "string", format: "binary" },
        },
      },
    },
  })
  @UseInterceptors(
    FilesInterceptor("media", MAX_POST_IMAGES, {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_IMAGE_SIZE,
        files: MAX_POST_IMAGES,
      },
      fileFilter: (_req, file, callback) => {
        if (!allowedImageMimeTypes.has(file.mimetype)) {
          return callback(
            new BadRequestException(
              "Only JPEG, PNG and WebP images are accepted.",
            ),
            false,
          );
        }

        callback(null, true);
      },
    }),
  )
  update(
    @CurrentUser() me: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdatePostDto,
    @UploadedFiles() files: Express.Multer.File[] = [],
  ) {
    return this.posts.update(id, me.id, dto, files);
  }

  @Delete("posts/:id")
  @HttpCode(204)
  async remove(
    @CurrentUser() me: AuthUser,
    @Param("id", ParseUUIDPipe) id: string
  ) {
    await this.posts.remove(id, me.id);
  }

  @Post("posts/:id/like")
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  like(@CurrentUser() me: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.posts.like(id, me.id);
  }

  @Delete("posts/:id/like")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  unlike(@CurrentUser() me: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.posts.unlike(id, me.id);
  }

  @Post("posts/:id/save")
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  save(@CurrentUser() me: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.posts.save(id, me.id);
  }

  @Delete("posts/:id/save")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  unsave(@CurrentUser() me: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.posts.unsave(id, me.id);
  }

  @Public()
  @Get("posts/:id/comments")
  comments(@Param("id", ParseUUIDPipe) id: string, @Query() q: CursorPageDto) {
    return this.posts.comments(id, q);
  }

  @Post("posts/:id/comments")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  addComment(
    @CurrentUser() me: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: CreateCommentDto
  ) {
    return this.posts.addComment(id, me.id, dto);
  }

  @Patch("posts/:id/comments/:commentId")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: "Edit your own comment",
    description: "Only the comment author or SUPER_ADMIN can edit a comment.",
  })
  editComment(
    @CurrentUser() me: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("commentId", ParseUUIDPipe) commentId: string,
    @Body() dto: UpdateCommentDto
  ) {
    return this.posts.editComment(id, commentId, me.id, dto);
  }

  @Delete("posts/:id/comments/:commentId")
  @HttpCode(204)
  async removeComment(
    @CurrentUser() me: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("commentId", ParseUUIDPipe) commentId: string
  ) {
    await this.posts.removeComment(id, commentId, me.id);
  }
}
