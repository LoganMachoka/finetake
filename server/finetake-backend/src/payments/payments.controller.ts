import { Body, Controller, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { timingSafeEqual } from 'crypto';
import { Request } from 'express';
import { CurrentUser, Public } from '../common/decorators';
import { AuthUser } from '../common/types';
import { Env } from '../config/env';
import { PayForPhotoDto } from './dto/payments.dto';
import { PaymentsService } from './payments.service';

@ApiTags('Payments (M-Pesa)')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService, private readonly config: ConfigService<Env, true>) {}

  @ApiBearerAuth()
  @Post('photo')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Start an M-Pesa STK Push to unlock a photo. Poll GET /payments/{id} for INITIATED|PENDING|SUCCESS|FAILED|CANCELLED|EXPIRED.' })
  payForPhoto(@CurrentUser() me: AuthUser, @Body() dto: PayForPhotoDto) { return this.payments.payForPhoto(me, dto); }

  @ApiBearerAuth()
  @Get(':id')
  status(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.payments.status(me, id); }

  /** Safaricom webhook. Protected by an unguessable path secret and an optional source-IP allowlist. */
  @Public()
  @SkipThrottle()
  @HttpCode(200)
  @ApiExcludeEndpoint()
  @Post('mpesa/callback/:secret')
  async callback(@Param('secret') secret: string, @Body() body: unknown, @Req() req: Request) {
    const expected = Buffer.from(this.config.get('MPESA_CALLBACK_SECRET', { infer: true }));
    const given = Buffer.from(secret);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new ForbiddenException();
    const allow = this.config.get('MPESA_CALLBACK_IPS', { infer: true }).split(',').map((s) => s.trim()).filter(Boolean);
    if (allow.length && !allow.includes((req.ip ?? '').replace('::ffff:', ''))) throw new ForbiddenException();
    await this.payments.handleCallback(body);
    return { ResultCode: 0, ResultDesc: 'Accepted' };
  }
}
