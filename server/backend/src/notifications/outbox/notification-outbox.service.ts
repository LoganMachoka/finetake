
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationEvent } from '../events/notification-event.interface';

@Injectable()
export class NotificationOutboxService {
  constructor(private readonly prisma: PrismaService) {}

  async enqueue(event: NotificationEvent): Promise<void> {
    if (event.actorId === event.recipientId) {
      return;
    }

    const payload: Prisma.InputJsonObject = {
      type: event.type,
      actorId: event.actorId,
      recipientId: event.recipientId,
      ...(event.entityId !== undefined && {
        entityId: event.entityId,
      }),
      ...(event.entityType !== undefined && {
        entityType: event.entityType,
      }),
      ...(event.metadata !== undefined && {
        metadata: event.metadata as Prisma.InputJsonObject,
      }),
      createdAt: event.createdAt.toISOString(),
    };

    await this.prisma.notificationOutbox.create({
      data: {
        eventType: event.type,
        payload,
      },
    });
  }
}
