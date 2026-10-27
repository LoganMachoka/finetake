import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    Logger,
    NotFoundException,
  } from '@nestjs/common';
  import {
    ConversationMessageType,
    NotificationEventType,
    Prisma,
  } from '@prisma/client';
  import { PrismaService } from '../prisma/prisma.service';
  import { NotificationEventsService } from '../notifications/events/notification-event.service';
  import { NotificationEvent } from '../notifications/events/notification-event.interface';
  import { GetRecentConversationsDto } from './dto/getRecentConversationsDto';
  import { MessageAttachment } from './dto/message-attachment.dto';
  
  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  
  /**
   * Build a public avatar URL from a MediaAsset storage key.
   * Cloudinary public IDs → full URL. Full URLs pass through.
   */
  function buildAvatarUrl(storageKey: string | null | undefined): string | null {
    if (!storageKey) return null;
    if (/^https?:\/\//i.test(storageKey)) return storageKey;
    const cloud = process.env.CLOUDINARY_CLOUD_NAME;
    if (!cloud) return storageKey; // dev fallback — no CDN configured
    return `https://res.cloudinary.com/${cloud}/image/upload/${storageKey}`;
  }
  
  /**
   * Fields needed to render a user anywhere in the conversation UI.
   * Maps directly to real Prisma columns; `profileImage` is derived in
   * `flattenPublicUser()` from `avatarAsset.storageKey`.
   */
  const PUBLIC_USER_SELECT = {
    id: true,
    displayName: true,
    handle: true,
    avatarAsset: { select: { storageKey: true } },
  } as const satisfies Prisma.UserSelect;
  
  const SENDER_SELECT = {
    ...PUBLIC_USER_SELECT,
    createdAt: true,
  } as const satisfies Prisma.UserSelect;
  
  type PublicUserRow = Prisma.UserGetPayload<{ select: typeof PUBLIC_USER_SELECT }>;
  type SenderRow = Prisma.UserGetPayload<{ select: typeof SENDER_SELECT }>;
  
  // ---------------------------------------------------------------------------
  // Service
  // ---------------------------------------------------------------------------
  
  @Injectable()
  export class ConversationsService {
    private readonly logger = new Logger(ConversationsService.name);
  
    constructor(
      private readonly prisma: PrismaService,
      private readonly notificationEvents: NotificationEventsService,
    ) {}
  
    // -------------------------------------------------------------------------
    // One-on-one
    // -------------------------------------------------------------------------
  
    async createOneOnOne(currentUserId: string, otherUserId: string) {
      if (currentUserId === otherUserId) {
        throw new BadRequestException(
          'Cannot create a conversation with yourself',
        );
      }
  
      const key = this.oneOnOneKey(currentUserId, otherUserId);
  
      const existing = await this.prisma.conversation.findUnique({
        where: { oneOnOneKey: key },
        include: {
          participants: { include: { user: { select: PUBLIC_USER_SELECT } } },
        },
      });
      if (existing) return existing;
  
      try {
        return await this.prisma.conversation.create({
          data: {
            isGroup: false,
            oneOnOneKey: key,
            participants: {
              createMany: {
                data: [{ userId: currentUserId }, { userId: otherUserId }],
                skipDuplicates: true,
              },
            },
          },
          include: {
            participants: { include: { user: { select: PUBLIC_USER_SELECT } } },
          },
        });
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          const raced = await this.prisma.conversation.findUnique({
            where: { oneOnOneKey: key },
            include: {
              participants: {
                include: { user: { select: PUBLIC_USER_SELECT } },
              },
            },
          });
          if (raced) return raced;
        }
        throw err;
      }
    }
  
    private oneOnOneKey(a: string, b: string): string {
      const [x, y] = [a, b].sort();
      return `${x}:${y}`;
    }
  
    // -------------------------------------------------------------------------
    // Guard
    // -------------------------------------------------------------------------
  
    private async ensureParticipant(conversationId: string, userId: string) {
      const p = await this.prisma.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId } },
        select: { id: true, lastReadAt: true, leftAt: true },
      });
      if (!p || p.leftAt) {
        throw new ForbiddenException('Not a conversation participant');
      }
      return p;
    }
  
    // -------------------------------------------------------------------------
    // Send
    // -------------------------------------------------------------------------
  
    async sendMessage(
      senderId: string,
      dto: {
        conversationId?: string;
        recipientId?: string;
        content?: string;
        attachments?: MessageAttachment[] | null;
      },
    ) {
      const conversationId = await this.resolveConversationId(senderId, dto);
      await this.ensureParticipant(conversationId, senderId);
  
      const trimmed = dto.content?.trim() ?? '';
      const hasAttachments = (dto.attachments?.length ?? 0) > 0;
      if (!trimmed && !hasAttachments) {
        throw new BadRequestException(
          'Message must have content or attachments',
        );
      }
  
      const type = this.inferMessageType(dto.attachments ?? null, trimmed);
      const attachments: Prisma.InputJsonValue | typeof Prisma.JsonNull =
        hasAttachments
          ? (dto.attachments as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull;
  
      const saved = await this.prisma.$transaction(async (tx) => {
        const msg = await tx.conversationMessage.create({
          data: {
            conversationId,
            senderId,
            content: trimmed,
            attachments,
            type,
          },
          include: { sender: { select: SENDER_SELECT } },
        });
        await tx.conversation.update({
          where: { id: conversationId },
          data: {
            lastMessageAt: msg.createdAt,
            lastMessageId: msg.id,
            updatedAt: new Date(),
          },
        });
        return msg;
      });
  
      const recipients = await this.prisma.conversationParticipant.findMany({
        where: { conversationId, userId: { not: senderId }, leftAt: null },
        select: { userId: true },
      });
  
      this.emitMessageNotifications(senderId, recipients, saved.id);
  
      return this.flattenMessage(saved);
    }
  
    private inferMessageType(
      attachments: MessageAttachment[] | null,
      text: string,
    ): ConversationMessageType {
      if (!attachments?.length) return ConversationMessageType.TEXT;
  
      const first = attachments[0] as unknown as { mime?: string; type?: string };
      const mime = first.mime ?? '';
      const kind = first.type ?? '';
      if (mime.startsWith('image/') || kind === 'IMAGE') {
        return ConversationMessageType.IMAGE;
      }
      if (mime.startsWith('video/') || kind === 'VIDEO') {
        return ConversationMessageType.VIDEO;
      }
      if (mime || kind === 'FILE') return ConversationMessageType.FILE;
      return text ? ConversationMessageType.TEXT : ConversationMessageType.FILE;
    }
  
    private async resolveConversationId(
      senderId: string,
      dto: { conversationId?: string; recipientId?: string },
    ): Promise<string> {
      if (dto.conversationId) return dto.conversationId;
      if (!dto.recipientId) {
        throw new BadRequestException('conversationId or recipientId required');
      }
      const conv = await this.createOneOnOne(senderId, dto.recipientId);
      return conv.id;
    }
  
    private emitMessageNotifications(
      actorId: string,
      recipients: { userId: string }[],
      entityId: string,
    ): void {
      for (const { userId } of recipients) {
        const event: NotificationEvent = {
          type: NotificationEventType.MESSAGE_SENT,
          actorId,
          recipientId: userId,
          entityId,
          entityType: 'ConversationMessage',
          createdAt: new Date(),
        };
        try {
          this.notificationEvents.emit(event);
        } catch (err) {
          this.logger.warn(
            `Failed to emit MESSAGE_SENT to ${userId}: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        }
      }
    }
  
    // -------------------------------------------------------------------------
    // Edit / delete
    // -------------------------------------------------------------------------
  
    async editMessage(senderId: string, messageId: string, newContent: string) {
      if (!newContent?.trim()) {
        throw new BadRequestException('Message content cannot be empty');
      }
  
      const message = await this.prisma.conversationMessage.findUnique({
        where: { id: messageId },
        select: { senderId: true, isDeleted: true },
      });
      if (!message) throw new NotFoundException('Message not found');
      if (message.senderId !== senderId) {
        throw new ForbiddenException('You can only edit your own message');
      }
      if (message.isDeleted) {
        throw new BadRequestException('Cannot edit a deleted message');
      }
  
      return this.prisma.conversationMessage.update({
        where: { id: messageId },
        data: {
          content: newContent.trim(),
          isEdited: true,
          editedAt: new Date(),
        },
        select: {
          id: true,
          conversationId: true,
          content: true,
          attachments: true,
          type: true,
          isEdited: true,
          editedAt: true,
          createdAt: true,
          senderId: true,
        },
      });
    }
  
    async deleteMessage(senderId: string, messageId: string) {
      const message = await this.prisma.conversationMessage.findUnique({
        where: { id: messageId },
        select: { senderId: true },
      });
      if (!message) throw new NotFoundException('Message not found');
      if (message.senderId !== senderId) {
        throw new ForbiddenException('You can only delete your own message');
      }
  
      return this.prisma.conversationMessage.update({
        where: { id: messageId },
        data: {
          content: '[message deleted]',
          isDeleted: true,
          deletedAt: new Date(),
          attachments: Prisma.JsonNull,
        },
        select: {
          id: true,
          conversationId: true,
          content: true,
          isDeleted: true,
          deletedAt: true,
          createdAt: true,
          senderId: true,
        },
      });
    }
  
    // -------------------------------------------------------------------------
    // Reads
    // -------------------------------------------------------------------------
  
    async getMessages(conversationId: string, limit = 50, cursor?: string) {
      const take = Math.min(Math.max(limit, 1), 100);
      const messages = await this.prisma.conversationMessage.findMany({
        where: { conversationId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        include: { sender: { select: SENDER_SELECT } },
      });
      return messages.map((m) => this.flattenMessage(m));
    }
  
    async getConversation(conversationId: string, userId: string) {
      await this.ensureParticipant(conversationId, userId);
  
      const convo = await this.prisma.conversation.findUnique({
        where: { id: conversationId },
        select: {
          id: true,
          isGroup: true,
          title: true,
          participants: {
            where: { leftAt: null },
            select: { user: { select: PUBLIC_USER_SELECT } },
          },
        },
      });
      if (!convo) throw new NotFoundException('Conversation not found');
  
      return {
        id: convo.id,
        isGroup: convo.isGroup,
        title: convo.title,
        participants: convo.participants.map((p) =>
          this.flattenPublicUser(p.user),
        ),
      };
    }
  
    async listConversationsForUser(userId: string) {
      const parts = await this.prisma.conversationParticipant.findMany({
        where: { userId, leftAt: null },
        select: {
          conversationId: true,
          lastReadAt: true,
          conversation: {
            select: {
              isGroup: true,
              title: true,
              participants: {
                where: { leftAt: null },
                select: { user: { select: PUBLIC_USER_SELECT } },
              },
              messages: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: {
                  id: true,
                  content: true,
                  createdAt: true,
                  type: true,
                  senderId: true,
                  sender: { select: PUBLIC_USER_SELECT },
                },
              },
            },
          },
        },
        // Schema uses `joinedAt`, not `createdAt`.
        orderBy: { joinedAt: 'desc' },
      });
  
      const unreadByConv = await this.unreadCountsFor(
        userId,
        parts.map((p) => ({
          conversationId: p.conversationId,
          lastReadAt: p.lastReadAt,
        })),
      );
  
      return parts.map((p) => {
        const lastMessage = p.conversation.messages[0] ?? null;
        return {
          conversationId: p.conversationId,
          isGroup: p.conversation.isGroup,
          title: p.conversation.title,
          participants: p.conversation.participants.map((pp) =>
            this.flattenPublicUser(pp.user),
          ),
          lastMessage: lastMessage
            ? {
                id: lastMessage.id,
                content: lastMessage.content,
                type: lastMessage.type,
                createdAt: lastMessage.createdAt,
                sender: this.flattenPublicUser(lastMessage.sender),
              }
            : null,
          unreadCount: unreadByConv.get(p.conversationId) ?? 0,
        };
      });
    }
  
    async getRecentConversations(
      userId: string,
      dto: GetRecentConversationsDto,
    ) {
      const take = Math.min(Math.max(dto.limit ?? 20, 1), 100);
  
      const parts = await this.prisma.conversationParticipant.findMany({
        where: { userId, leftAt: null },
        select: {
          conversationId: true,
          lastReadAt: true,
          conversation: {
            select: {
              id: true,
              isGroup: true,
              title: true,
              participants: {
                where: { leftAt: null },
                select: {
                  userId: true,
                  user: { select: PUBLIC_USER_SELECT },
                },
              },
              messages: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: {
                  content: true,
                  type: true,
                  createdAt: true,
                  senderId: true,
                },
              },
            },
          },
        },
        orderBy: { conversation: { lastMessageAt: 'desc' } },
        take,
      });
  
      const unreadByConv = await this.unreadCountsFor(
        userId,
        parts.map((p) => ({
          conversationId: p.conversationId,
          lastReadAt: p.lastReadAt,
        })),
      );
  
      return parts.map((cp) => {
        const convo = cp.conversation;
        const lastMessage = convo.messages[0] ?? null;
        return {
          conversationId: convo.id,
          isGroup: convo.isGroup,
          title: convo.title,
          participants: convo.participants
            .filter((p) => p.userId !== userId)
            .map((p) => this.flattenPublicUser(p.user)),
          lastMessage: lastMessage
            ? {
                content: lastMessage.content,
                type: lastMessage.type,
                createdAt: lastMessage.createdAt,
                senderId: lastMessage.senderId,
              }
            : null,
          unreadCount: unreadByConv.get(convo.id) ?? 0,
        };
      });
    }
  
    async markAsRead(conversationId: string, userId: string, at?: Date) {
      const result = await this.prisma.conversationParticipant.updateMany({
        where: { conversationId, userId, leftAt: null },
        data: { lastReadAt: at ?? new Date() },
      });
      if (result.count === 0) {
        throw new ForbiddenException('Not a conversation participant');
      }
      return { success: true };
    }

      /**
   * IDs of every conversation the user is still an active participant in.
   * Used by DmsGateway on connect to auto-join all rooms in one query.
   */
  async getConversationIdsForUser(userId: string): Promise<string[]> {
    const rows = await this.prisma.conversationParticipant.findMany({
      where: { userId, leftAt: null },
      select: { conversationId: true },
    });
    return rows.map((r) => r.conversationId);
  }
  
    // -------------------------------------------------------------------------
    // Internals
    // -------------------------------------------------------------------------
  
    /**
     * One groupBy per distinct lastReadAt bucket. Typically 1–3 queries.
     * For 5000 users this replaces ~150k per-request COUNT queries.
     */
    private async unreadCountsFor(
      userId: string,
      entries: { conversationId: string; lastReadAt: Date | null }[],
    ): Promise<Map<string, number>> {
      const out = new Map<string, number>();
      if (entries.length === 0) return out;
  
      const byThreshold = new Map<number, string[]>();
      for (const e of entries) {
        const ts = (e.lastReadAt ?? new Date(0)).getTime();
        const bucket = byThreshold.get(ts) ?? [];
        bucket.push(e.conversationId);
        byThreshold.set(ts, bucket);
      }
  
      await Promise.all(
        [...byThreshold.entries()].map(async ([ts, convIds]) => {
          const grouped = await this.prisma.conversationMessage.groupBy({
            by: ['conversationId'],
            where: {
              conversationId: { in: convIds },
              senderId: { not: userId },
              isDeleted: false,
              createdAt: { gt: new Date(ts) },
            },
            _count: { _all: true },
          });
          for (const g of grouped) {
            out.set(g.conversationId, g._count._all);
          }
        }),
      );
  
      return out;
    }
  
    /**
     * Response shape for a user. Keeps `name` and `profileImage` so the
     * existing frontend contract doesn't change, while the source fields
     * remain `displayName` + `avatarAsset.storageKey` in the DB.
     */
    private flattenPublicUser(u: PublicUserRow) {
      return {
        id: u.id,
        name: u.displayName,
        handle: u.handle,
        profileImage: buildAvatarUrl(u.avatarAsset?.storageKey),
      };
    }
  
    private flattenMessage(m: {
      id: string;
      conversationId: string;
      content: string;
      attachments: Prisma.JsonValue | null;
      type: ConversationMessageType;
      isDeleted: boolean;
      isEdited: boolean;
      editedAt: Date | null;
      createdAt: Date;
      senderId: string;
      sender: SenderRow;
    }) {
      return {
        id: m.id,
        conversationId: m.conversationId,
        content: m.content,
        attachments: m.attachments,
        type: m.type,
        isDeleted: m.isDeleted,
        isEdited: m.isEdited,
        editedAt: m.editedAt,
        createdAt: m.createdAt,
        senderId: m.senderId,
        sender: this.flattenPublicUser(m.sender),
      };
    }
  }