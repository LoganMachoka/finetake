
import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import { Job } from 'bullmq';

import { NotificationEvent } from './notification-event.interface';

@Processor('notification-events', {
  concurrency: 10,
})
@Injectable()
export class NotificationEventProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationEventProcessor.name);

  constructor(private readonly eventEmitter: EventEmitter2) {
    super();
  }

  async process(job: Job<NotificationEvent>): Promise<void> {
    if (job.name !== 'process-notification-event') {
      throw new Error(`Unsupported notification job: ${job.name}`);
    }

    const event: NotificationEvent = {
      ...job.data,
      createdAt: new Date(job.data.createdAt),
    };

    this.eventEmitter.emit('notification.event', event);

    this.logger.debug(
      `Dispatched notification event ${event.type}; job=${job.id}`,
    );
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<NotificationEvent> | undefined, error: Error): void {
    this.logger.error(
      `Notification job ${job?.id ?? 'unknown'} failed: ${error.message}`,
      error.stack,
    );
  }
}
