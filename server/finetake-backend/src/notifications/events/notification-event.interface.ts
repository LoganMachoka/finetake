// src/notifications/events/notification-event.interface.ts
import { NotificationEventType, Prisma } from '@prisma/client';

// Re-export so all consumers get the same type as the DB.
export { NotificationEventType };

export interface NotificationEvent {
  type: NotificationEventType;
  actorId: string;
  recipientId: string;
  entityId?: string;
  entityType?: string;
  metadata?: Prisma.JsonObject;
  createdAt: Date;
}