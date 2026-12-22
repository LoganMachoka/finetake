
import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class NotificationOutboxDispatcher {
  private readonly logger = new Logger(NotificationOutboxDispatcher.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('notification-events')
    private readonly queue: Queue,
  ) {}

  @Cron(CronExpression.EVERY_10_SECONDS)
  async dispatch(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      const staleBefore = new Date(Date.now() - 60_000);

      const rows = await this.prisma.notificationOutbox.findMany({
        where: {
          OR: [
            {
              status: 'PENDING',
              availableAt: { lte: new Date() },
            },
            {
              status: 'QUEUED',
              updatedAt: { lt: staleBefore },
            },
          ],
        },
        orderBy: { createdAt: 'asc' },
        take: 100,
      });

      for (const row of rows) {
        try {
          const claimed = await this.prisma.notificationOutbox.updateMany({
            where: {
              id: row.id,
              status: row.status,
              updatedAt: row.updatedAt,
            },
            data: { status: 'QUEUED' },
          });

          if (claimed.count === 0) continue;

          await this.queue.add(
            'process-outbox-event',
            { outboxId: row.id },
            {
              jobId: `notification-${row.id}-${Date.now()}`,
              attempts: 5,
              backoff: {
                type: 'exponential',
                delay: 1000,
              },
              removeOnComplete: 1000,
              removeOnFail: 1000,
            },
          );
        } catch (error) {
          this.logger.error(
            `Could not dispatch notification outbox ${row.id}`,
            error instanceof Error ? error.stack : String(error),
          );

          await this.prisma.notificationOutbox.updateMany({
            where: {
              id: row.id,
              status: 'QUEUED',
            },
            data: {
              status: 'PENDING',
              lastError:
                error instanceof Error ? error.message : String(error),
            },
          });
        }
      }
    } finally {
      this.running = false;
    }
  }
}
