
/* eslint-disable prettier/prettier */
import { Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { NotificationEvent } from '../events/notification-event.interface';
import { NotificationRealtimeService } from '../realtime/notification-realtime.service';

@Injectable()
export class NotificationStorageService {
  private readonly prisma = new PrismaClient();

  constructor(
    private readonly realtime: NotificationRealtimeService,
  ) {}

  async store(event: NotificationEvent, aggregatable: boolean) {
    let notification;

    const metadata: Prisma.InputJsonValue | typeof Prisma.JsonNull =
      event.metadata === undefined ? Prisma.JsonNull : event.metadata;

    if (!aggregatable) {
      notification = await this.prisma.notification.create({
        data: {
          userId: event.recipientId,
          actorIds: [event.actorId],
          type: event.type,
          entityId: event.entityId,
          metadata,
          count: 1,
          seen: false,
          createdAt: event.createdAt,
        },
      });
    } else {
      const existing = await this.prisma.notification.findFirst({
        where: {
          userId: event.recipientId,
          type: event.type,
          entityId: event.entityId,
          seen: false,
        },
      });

      if (existing) {
        notification = await this.prisma.notification.update({
          where: { id: existing.id },
          data: {
            actorIds: { push: event.actorId },
            count: { increment: 1 },
          },
        });
      } else {
        notification = await this.prisma.notification.create({
          data: {
            userId: event.recipientId,
            actorIds: [event.actorId],
            type: event.type,
            entityId: event.entityId,
            metadata,
            count: 1,
            seen: false,
            createdAt: event.createdAt,
          },
        });
      }
    }

    await this.realtime.emitToUser(event.recipientId, {
      id: notification.id,
      type: notification.type,
      entityId: notification.entityId,
      count: notification.count,
      actorIds: notification.actorIds,
      createdAt: notification.createdAt,
    });

    return notification;
  }
}
