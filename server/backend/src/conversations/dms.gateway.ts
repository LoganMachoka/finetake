import {
    WebSocketGateway,
    WebSocketServer,
    SubscribeMessage,
    ConnectedSocket,
    MessageBody,
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    WsException,
  } from '@nestjs/websockets';
  import { Server, Socket } from 'socket.io';
  import { Logger } from '@nestjs/common';
  import { JwtService } from '@nestjs/jwt';
  import { plainToInstance } from 'class-transformer';
  import {
    validateSync,
    IsOptional,
    IsString,
    IsArray,
  } from 'class-validator';
  import { ConversationsService } from './conversations.service';
  import { MessageAttachment } from './dto/message-attachment.dto';
  
  // ---------------------------------------------------------------------------
  // Token-bucket rate limiter (per process).
  // Move to Redis when you run more than one instance.
  // ---------------------------------------------------------------------------
  
  const BUCKET_CAPACITY = 30;
  const REFILL_MS = 1000;
  const TOKEN_BUCKETS = new Map<string, { tokens: number; updatedAt: number }>();
  
  async function consumeToken(userId: string): Promise<boolean> {
    const now = Date.now();
    const b = TOKEN_BUCKETS.get(userId) ?? {
      tokens: BUCKET_CAPACITY,
      updatedAt: now,
    };
    const refill = Math.floor((now - b.updatedAt) / REFILL_MS);
    if (refill > 0) {
      b.tokens = Math.min(BUCKET_CAPACITY, b.tokens + refill);
      b.updatedAt = now;
    }
    if (b.tokens <= 0) {
      TOKEN_BUCKETS.set(userId, b);
      return false;
    }
    b.tokens -= 1;
    TOKEN_BUCKETS.set(userId, b);
    return true;
  }
  
  // ---------------------------------------------------------------------------
  // Types
  // ---------------------------------------------------------------------------
  
  interface JwtPayload {
    sub: string;
    email?: string;
    iat?: number;
    exp?: number;
  }
  
  interface SocketUser {
    id: string;
    email: string;
  }
  
  type AuthedSocket = Socket & {
    data: {
      user?: SocketUser;
    };
  };
  
  class SendMessageDto {
    @IsOptional()
    @IsString()
    conversationId?: string;
  
    @IsOptional()
    @IsString()
    recipientId?: string;
  
    @IsString()
    content!: string;
  
    @IsOptional()
    @IsArray()
    attachments?: MessageAttachment[];
  
    // Optional client-generated correlation id (see comment near use below).
    @IsOptional()
    @IsString()
    tempId?: string;
  }
  
  // ---------------------------------------------------------------------------
  // Gateway
  // ---------------------------------------------------------------------------
  
  @WebSocketGateway({
    namespace: '/dm',
    cors: { origin: '*' },
  })
  export class DmsGateway
    implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
  {
    @WebSocketServer()
    server!: Server;
  
    private readonly logger = new Logger(DmsGateway.name);
  
    constructor(
      private readonly convService: ConversationsService,
      private readonly jwtService: JwtService,
    ) {}
  
    afterInit(): void {
      this.logger.log('DmsGateway initialized');
    }
  
    // -------------------------------------------------------------------------
    // Connection lifecycle
    // -------------------------------------------------------------------------
  
    async handleConnection(client: AuthedSocket): Promise<void> {
      try {
        const token = this.extractToken(client);
        if (!token) throw new Error('No token');
  
        // ✅ FIX #1: verifyAsync (verifyToken does not exist on JwtService)
        const payload = await this.jwtService.verifyAsync<JwtPayload>(token);
        if (!payload?.sub) throw new Error('Invalid token');
  
        const user: SocketUser = {
          id: payload.sub,
          email: payload.email ?? payload.sub,
        };
        client.data.user = user;
  
        // Auto-join all conversation rooms.
        // Expose this from ConversationsService rather than reaching into
        // `prisma` via bracket-string access.
        const conversationIds =
          await this.convService.getConversationIdsForUser(user.id);
  
        for (const conversationId of conversationIds) {
          await client.join(this.roomName(conversationId));
        }
  
        this.logger.log(
          `DM client connected: ${client.id} user:${user.id} (joined ${conversationIds.length} rooms)`,
        );
      } catch (err) {
        // ✅ FIX #2: err is `unknown`; `.message` needs a type guard.
        const message = err instanceof Error ? err.message : String(err);
        this.logger.warn(`DM auth failed: ${message}`);
  
        client.emit('error', {
          code: 'AUTH_FAILED',
          message: 'Authentication failed',
        });
        client.disconnect(true);
      }
    }
  
    handleDisconnect(client: AuthedSocket): void {
      const userId = client.data?.user?.id ?? 'unknown';
      this.logger.log(`DM client disconnected ${client.id} user:${userId}`);
    }
  
    // -------------------------------------------------------------------------
    // Room helpers
    // -------------------------------------------------------------------------
  
    private roomName(conversationId: string): string {
      return `conv:${conversationId}`;
    }
  
    private extractToken(client: Socket): string | undefined {
      const fromAuth = (client.handshake.auth as { token?: string } | undefined)
        ?.token;
      if (fromAuth) return fromAuth;
  
      const hdr = client.handshake.headers?.authorization ?? null;
      if (hdr && hdr.startsWith('Bearer ')) return hdr.slice('Bearer '.length);
  
      const q = client.handshake.query?.token;
      return typeof q === 'string' ? q : undefined;
    }
  
    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------
  
    @SubscribeMessage('join')
    async onJoin(
      @MessageBody() data: { conversationId?: string },
      @ConnectedSocket() client: AuthedSocket,
    ) {
      const user = client.data.user;
      if (!user) {
        client.emit('error', { code: 'NO_AUTH', message: 'Not authenticated' });
        return;
      }
      if (!data?.conversationId) {
        client.emit('error', {
          code: 'BAD_REQUEST',
          message: 'conversationId required',
        });
        return;
      }
  
      // Authorize via the service (it throws ForbiddenException if not a member)
      try {
        await this.convService.getConversation(data.conversationId, user.id);
      } catch {
        client.emit('error', {
          code: 'FORBIDDEN',
          message: 'Not a participant',
        });
        return;
      }
  
      const room = this.roomName(data.conversationId);
      await client.join(room);
      client.emit('joined', { conversationId: data.conversationId });
      this.logger.log(`Socket ${client.id} joined ${room}`);
    }
  
    @SubscribeMessage('leave')
    async onLeave(
      @MessageBody() data: { conversationId?: string },
      @ConnectedSocket() client: AuthedSocket,
    ) {
      if (!data?.conversationId) return;
      const room = this.roomName(data.conversationId);
      await client.leave(room);
      client.emit('left', { conversationId: data.conversationId });
      this.logger.log(`Socket ${client.id} left ${room}`);
    }
  
    @SubscribeMessage('message')
    async onMessage(
      @MessageBody() payload: unknown,
      @ConnectedSocket() client: AuthedSocket,
    ) {
      const user = client.data.user;
      if (!user) {
        client.emit('error', { code: 'NO_AUTH', message: 'Not authenticated' });
        return;
      }
  
      // ✅ FIX #3: consumeToken is defined above (module scope), so it resolves.
      const allowed = await consumeToken(user.id);
      if (!allowed) {
        client.emit('error', {
          code: 'RATE_LIMIT',
          message: 'Too many messages. Slow down.',
        });
        return;
      }
  
      const dto = plainToInstance(SendMessageDto, payload);
      const errs = validateSync(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      if (errs.length > 0) {
        client.emit('error', {
          code: 'INVALID_PAYLOAD',
          message: 'Invalid payload',
          details: errs,
        });
        return;
      }
  
      let savedMessage: Awaited<ReturnType<ConversationsService['sendMessage']>>;
      try {
        savedMessage = await this.convService.sendMessage(user.id, {
          conversationId: dto.conversationId,
          recipientId: dto.recipientId,
          content: dto.content,
          attachments: dto.attachments ?? null,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.warn(`dm:send failed user=${user.id}: ${message}`);
        client.emit('error', {
          code: 'SEND_FAILED',
          message,
        });
        return;
      }
  
      const room = this.roomName(savedMessage.conversationId);
      if (!client.rooms.has(room)) {
        await client.join(room);
      }
  
      this.server.to(room).emit('message', savedMessage);
      client.emit('message:sent', {
        tempId: dto.tempId ?? null,
        id: savedMessage.id,
        conversationId: savedMessage.conversationId,
      });
    }
  }