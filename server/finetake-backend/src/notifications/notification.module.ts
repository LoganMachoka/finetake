
import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';

import { NotificationDecisionListener } from './decision/notification-decision.listener';
import { NotificationDecisionService } from './decision/notification-decision.service';
import { NotificationStorageService } from './storage/notification-storage.service';
import { NotificationRepository } from './storage/notification.repository';
import { NotificationRealtimeService } from './realtime/notification-realtime.service';
import { NotificationGateway } from './realtime/notification.gateway';
import { NotificationController } from './api/notification.controller';
import { NotificationService } from './api/notification.service';
import { NotificationEventsService } from './events/notification-event.service';
import { NotificationEventProcessor } from './events/notification-event.processor';
import { NotificationOutboxDispatcher } from './outbox/notification-outbox.dispatcher';
import { NotificationOutboxProcessor } from './outbox/notification-outbox.processor';
import { NotificationOutboxService } from './outbox/notification-outbox.service';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'notification-events',
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: 1000,
        removeOnFail: 1000,
      },
    }),
    BullModule.registerQueue({
      name: 'notification-events',
    }),
  ],
  controllers: [NotificationController],
  providers: [
    NotificationEventsService,
    NotificationEventProcessor,
    NotificationDecisionListener,
    NotificationDecisionService,
    NotificationRepository,
    NotificationStorageService,
    NotificationGateway,
    NotificationRealtimeService,
    NotificationService,
    NotificationOutboxService,
    NotificationOutboxDispatcher,
    NotificationOutboxProcessor,
  ],
  exports: [NotificationEventsService],
})
export class NotificationsModule {}
