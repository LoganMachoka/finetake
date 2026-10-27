
import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationEvent } from '../events/notification-event.interface';

interface OutboxJob {
  outboxId: string;
}

@Processor('notification-events', { concurrency: 10 })
@Injectable()
export class NotificationOutboxProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationOutboxProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {
    super();
  }

  async process(job: Job<OutboxJob>): Promise<void> {
    if (job.name !== 'process-outbox-event') {
      throw new Error(`Unsupported notification job: ${job.name}`);
    }

    const row = await this.prisma.notificationOutbox.findUnique({
      where: { id: job.data.outboxId },
    });

    if (!row || row.status === 'DELIVERED') return;

    try {
      const payload = row.payload as unknown as NotificationEvent;

      const event: NotificationEvent = {
        ...payload,
        createdAt: new Date(payload.createdAt),
      };

      await this.events.emitAsync('notification.event', event);

      await this.prisma.notificationOutbox.update({
        where: { id: row.id },
        data: {
          status: 'DELIVERED',
          deliveredAt: new Date(),
          attempts: { increment: 1 },
          lastError: null,
        },
      });
    } catch (error) {
      await this.prisma.notificationOutbox.updateMany({
        where: {
          id: row.id,
          status: { not: 'DELIVERED' },
        },
        data: {
          status: 'PENDING',
          attempts: { increment: 1 },
          lastError:
            error instanceof Error ? error.message : String(error),
          availableAt: new Date(Date.now() + 5000),
        },
      });

      throw error;
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<OutboxJob> | undefined, error: Error): void {
    this.logger.error(
      `Notification job ${job?.id ?? 'unknown'} failed: ${error.message}`,
      error.stack,
    );
  }
}
