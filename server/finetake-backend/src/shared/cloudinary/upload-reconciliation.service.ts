import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { MediaUploadAttemptStatus } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import {
  FinetakeCloudinaryService,
  FinetakeUploadType,
  toAssetKind,
} from './cloudinary.service';

@Injectable()
export class UploadReconciliationService {
  private readonly logger = new Logger(UploadReconciliationService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: FinetakeCloudinaryService,
  ) {}

  async begin(
    ownerId: string,
    uploadType: FinetakeUploadType,
    publicId: string,
    resourceType: 'image' | 'video' | 'raw' = 'image',
    cloudinaryType: 'upload' | 'authenticated' | 'private' = 'upload',
  ): Promise<string> {
    const attempt = await this.prisma.mediaUploadAttempt.create({
      data: {
        ownerId,
        uploadType: toAssetKind(uploadType),
        publicId,
        resourceType,
        cloudinaryType,
      },
      select: { id: true },
    });
    return attempt.id;
  }

  async markUploaded(attemptId: string): Promise<void> {
    await this.prisma.mediaUploadAttempt.update({
      where: { id: attemptId },
      data: {
        status: MediaUploadAttemptStatus.UPLOADED,
        uploadedAt: new Date(),
      },
    });
  }

  async markCommitted(attemptIds: string[]): Promise<void> {
    if (attemptIds.length === 0) return;

    await this.prisma.mediaUploadAttempt.updateMany({
      where: { id: { in: attemptIds } },
      data: {
        status: MediaUploadAttemptStatus.COMMITTED,
        committedAt: new Date(),
      },
    });
  }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async reconcile(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      const cutoff = new Date(Date.now() - 15 * 60 * 1000);

      const attempts = await this.prisma.mediaUploadAttempt.findMany({
        where: {
          status: {
            in: [
              MediaUploadAttemptStatus.PENDING,
              MediaUploadAttemptStatus.UPLOADED,
            ],
          },
          createdAt: { lt: cutoff },
        },
        orderBy: { createdAt: 'asc' },
        take: 100,
      });

      for (const attempt of attempts) {
        try {
          const referenced = await this.prisma.mediaAsset.findUnique({
            where: { storageKey: attempt.publicId },
            select: { id: true },
          });

          if (referenced) {
            await this.prisma.mediaUploadAttempt.update({
              where: { id: attempt.id },
              data: {
                status: MediaUploadAttemptStatus.COMMITTED,
                committedAt: new Date(),
              },
            });
            continue;
          }

          // ⚠️ See bug note below about the `type` argument.
          await this.cloudinary.deleteMedia(
            attempt.publicId,
            attempt.resourceType as 'image' | 'video' | 'raw',
            attempt.cloudinaryType as 'upload' | 'authenticated' | 'private',
          );

          await this.prisma.mediaUploadAttempt.update({
            where: { id: attempt.id },
            data: {
              status: MediaUploadAttemptStatus.CLEANED,
              cleanedAt: new Date(),
            },
          });
        } catch (error) {
          this.logger.error(
            `Upload reconciliation failed for ${attempt.id} (${attempt.publicId})`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
    } finally {
      this.running = false;
    }
  }
}