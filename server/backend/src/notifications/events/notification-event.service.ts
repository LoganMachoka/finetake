
import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

import { NotificationEvent } from './notification-event.interface';

@Injectable()
export class NotificationEventsService {
  private readonly logger = new Logger(NotificationEventsService.name);

  constructor(
    @InjectQueue('notification-events')
    private readonly queue: Queue<NotificationEvent>,
  ) {}

  async emit(event: NotificationEvent): Promise<void> {
    const serializableEvent = {
      ...event,
      createdAt: event.createdAt ?? new Date(),
    };

    try {
      await this.queue.add('process-notification-event', serializableEvent, {
        jobId: undefined,
      });
    } catch (error) {
      this.logger.error(
        `Failed to enqueue notification event: ${event.type}`,
        error instanceof Error ? error.stack : String(error),
      );

      throw error;
    }
  }
}
