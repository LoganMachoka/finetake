
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import { Env } from '../config/env';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AuthUser } from '../common/types';
import { PayForPhotoDto } from './dto/payments.dto';
import { PaymentsService } from './payments.service';

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  private readonly logger = new Logger(PaymentsController.name);

  constructor(
    private readonly payments: PaymentsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Post('photo')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Initiate an M-Pesa payment to unlock a photo',
  })
  async payForPhoto(
    @Req() req: Request & { user: AuthUser },
    @Body() dto: PayForPhotoDto,
  ) {
    this.logger.log(`payForPhoto reached controller (user ${req.user?.id})`);

    try {
      return await this.payments.payForPhoto(req.user, dto);
    } catch (error: unknown) {
      this.logger.error(
        `payForPhoto failed: ${error instanceof Error ? error.stack : String(error)}`,
      );
      throw error;
    }
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Get the status of your payment',
  })
  async status(
    @Req() req: Request & { user: AuthUser },
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.payments.status(req.user, id);
  }

  /**
   * Safaricom calls this endpoint without a user JWT.
   * The callback secret must be unpredictable and kept out of source control.
   */
  @Post('mpesa/callback/:secret')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Safaricom M-Pesa STK callback',
  })
  async mpesaCallback(
    @Param('secret') suppliedSecret: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    this.verifyCallbackSecret(suppliedSecret);
    this.verifyCallbackIp(req);

    try {
      await this.payments.handleCallback(body);
    } catch (error: unknown) {
      // Log no callback body, phone number, receipt, or credentials.
      this.logger.error(
        `M-Pesa callback processing failed: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );

      /*
       * Return a non-2xx response if processing failed unexpectedly so
       * Safaricom can retry where its callback delivery policy supports it.
       */
      throw error;
    }

    return {
      ResultCode: 0,
      ResultDesc: 'Accepted',
    };
  }

  private verifyCallbackSecret(suppliedSecret: string): void {
    const configuredSecret = this.config.get(
      'MPESA_CALLBACK_SECRET',
      { infer: true },
    );

    if (
      typeof configuredSecret !== 'string' ||
      configuredSecret.length < 32 ||
      typeof suppliedSecret !== 'string'
    ) {
      throw new UnauthorizedException('Invalid callback credentials');
    }

    const expected = Buffer.from(configuredSecret, 'utf8');
    const supplied = Buffer.from(suppliedSecret, 'utf8');

    if (
      expected.length !== supplied.length ||
      !timingSafeEqual(expected, supplied)
    ) {
      throw new UnauthorizedException('Invalid callback credentials');
    }
  }

  private verifyCallbackIp(req: Request): void {
    const configured = this.config.get('MPESA_CALLBACK_IPS', {
      infer: true,
    });

    if (!configured?.trim()) {
      return;
    }

    const allowedIps = configured
      .split(',')
      .map((ip) => ip.trim())
      .filter(Boolean);

    const remoteAddress = req.ip?.replace(/^::ffff:/, '');

    if (!remoteAddress || !allowedIps.includes(remoteAddress)) {
      this.logger.warn('Rejected M-Pesa callback from an unapproved IP');
      throw new UnauthorizedException('Callback source not allowed');
    }
  }
}
