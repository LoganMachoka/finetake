
/* eslint-disable prettier/prettier */
import { Prisma } from '@prisma/client';

export const NotificationEventType = {
  CREATED: 'CREATED',
  UPDATED: 'UPDATED',
  DELETED: 'DELETED',
  FOLLOWED: 'FOLLOWED',
  MESSAGE_SENT: 'MESSAGE_SENT',
  POST_LIKED: 'POST_LIKED',
  POST_COMMENTED: 'POST_COMMENTED',
  PROFILE_VIEWED: 'PROFILE_VIEWED',
} as const;

export type NotificationEventType =
  (typeof NotificationEventType)[keyof typeof NotificationEventType];

export interface NotificationEvent {
  type: NotificationEventType;
  actorId: string;
  recipientId: string;
  entityId?: string;
  entityType?: string;
  metadata?: Prisma.JsonObject;
  createdAt: Date;
}
