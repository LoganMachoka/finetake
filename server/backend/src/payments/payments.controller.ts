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
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ConfigService } from "@nestjs/config";
import { Throttle } from "@nestjs/throttler";
import { timingSafeEqual } from "crypto";
import type { Request } from "express";
import { Env } from "../config/env";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { AuthedRequest, AuthUser } from "../common/types";
import { PayForPhotoDto } from "./dto/payments.dto";
import { PaymentsService } from "./payments.service";
import { CreatorPayoutsService } from "./creator-payouts.service";
import { Role } from "@prisma/client";
import { Roles } from "src/common/decorators";
import { RequestCreatorPayoutDto } from "./dto/request-creator-payout.dto";
import { ReconcileCreatorPayoutDto } from "./dto/reconcile-creator-payout.dto";

@ApiTags("Payments")
@Controller("payments")
export class PaymentsController {
  private readonly logger = new Logger(PaymentsController.name);

  constructor(
    private readonly payments: PaymentsService,
    private readonly config: ConfigService<Env, true>,
    private readonly creatorPayouts: CreatorPayoutsService
  ) {}

  @Post("photo")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: "Initiate an M-Pesa payment to unlock a photo",
  })
  async payForPhoto(
    @Req() req: Request & { user: AuthUser },
    @Body() dto: PayForPhotoDto
  ) {
    this.logger.log(`payForPhoto reached controller (user ${req.user?.id})`);

    try {
      return await this.payments.payForPhoto(req.user, dto);
    } catch (error: unknown) {
      this.logger.error(
        `payForPhoto failed: ${
          error instanceof Error ? error.stack : String(error)
        }`
      );
      throw error;
    }
  }

  /**
   * Returns the authenticated photographer's earnings and available balance.
   */
  @Get("payouts/balance")
  @UseGuards(JwtAuthGuard)
  @Roles(Role.PHOTOGRAPHER)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: "Get photographer payout balance",
  })
  async payoutBalance(@Req() req: Request & { user: AuthUser }) {
    return this.creatorPayouts.getBalance(req.user);
  }

  /**
   * Requests withdrawal of all currently available creator earnings.
   * The amount is calculated and reserved by the backend.
   */
  @Post("payouts/request")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Request withdrawal of available photographer earnings",
  })
  async requestPayout(
    @Req() req: Request & { user: AuthUser },
    @Body() dto: RequestCreatorPayoutDto
  ) {
    return this.creatorPayouts.requestPayout(req.user, dto);
  }

  @Get("payouts")
  @UseGuards(JwtAuthGuard)
  @Roles(Role.PHOTOGRAPHER)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: "Get photographer payout history",
  })
  async payoutHistory(
    @Req() req: Request & { user: AuthUser },
    @Query("cursor", new ParseUUIDPipe({ optional: true }))
    cursor?: string
  ) {
    return this.creatorPayouts.getPayoutHistory(req.user, cursor);
  }

  @Get("admin/payouts/pending")
  @UseGuards(JwtAuthGuard)
  @Roles(Role.SUPER_ADMIN)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: "List pending creator payouts",
  })
  async pendingPayouts(@Req() req: Request & { user: AuthUser }) {
    return this.creatorPayouts.getPendingPayouts(req.user);
  }

  @Post("admin/payouts/:id/process")
  @UseGuards(JwtAuthGuard)
  @Roles(Role.SUPER_ADMIN)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Submit an approved creator payout to M-Pesa B2C",
  })
  async processPayout(
    @Req() req: Request & { user: AuthUser },
    @Param("id", new ParseUUIDPipe()) id: string
  ) {
    return this.creatorPayouts.processPayout(id, req.user);
  }

  @Get('admin/payouts/processing')
@UseGuards(JwtAuthGuard)
@Roles(Role.SUPER_ADMIN)
@ApiBearerAuth()
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@ApiOperation({ summary: 'List payouts awaiting B2C completion or reconciliation' })
async getProcessingPayouts( @Req() req: Request & { user: AuthUser }) {
  return this.creatorPayouts.getProcessingPayouts(req.user);
}

@Post('admin/payouts/:id/reconcile')
@UseGuards(JwtAuthGuard)
@Roles(Role.SUPER_ADMIN)
@ApiBearerAuth()
@Throttle({ default: { limit: 5, ttl: 60_000 } })
@HttpCode(HttpStatus.OK)
@ApiOperation({ summary: 'Manually reconcile a creator payout' })
async reconcilePayout(
  @Param('id', ParseUUIDPipe) id: string,
  @Body() dto: ReconcileCreatorPayoutDto,
  @Req() req: Request & { user: AuthUser },
) {
  return this.creatorPayouts.reconcilePayout(id, req.user, dto);
}

  @Post("mpesa/b2c/result/:secret")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: "Receive Safaricom B2C payment results" })
  async mpesaB2cResult(
    @Param("secret") suppliedSecret: string,
    @Body() body: unknown,
    @Req() req: Request
  ) {
    this.verifyCallbackSecret(suppliedSecret);
    this.verifyCallbackIp(req);

    await this.creatorPayouts.handleB2cResult(body);

    return { ResultCode: 0, ResultDesc: "Accepted" };
  }

  @Post("mpesa/b2c/timeout/:secret")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: "Receive Safaricom B2C timeout notifications" })
  async mpesaB2cTimeout(
    @Param("secret") suppliedSecret: string,
    @Body() body: unknown,
    @Req() req: Request
  ) {
    this.verifyCallbackSecret(suppliedSecret);
    this.verifyCallbackIp(req);

    await this.creatorPayouts.handleB2cTimeout(body);

    return { ResultCode: 0, ResultDesc: "Accepted" };
  }

  @Get(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: "Get the status of your payment",
  })
  async status(
    @Req() req: Request & { user: AuthUser },
    @Param("id", new ParseUUIDPipe()) id: string
  ) {
    return this.payments.status(req.user, id);
  }

  /**
   * Safaricom calls this endpoint without a user JWT.
   * The callback secret must be unpredictable and kept out of source control.
   */
  @Post("mpesa/callback/:secret")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({
    summary: "Safaricom M-Pesa STK callback",
  })
  async mpesaCallback(
    @Param("secret") suppliedSecret: string,
    @Body() body: unknown,
    @Req() req: Request
  ) {
    this.verifyCallbackSecret(suppliedSecret);
    this.verifyCallbackIp(req);

    try {
      await this.payments.handleCallback(body);
    } catch (error: unknown) {
      // Log no callback body, phone number, receipt, or credentials.
      this.logger.error(
        `M-Pesa callback processing failed: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );

      /*
       * Return a non-2xx response if processing failed unexpectedly so
       * Safaricom can retry where its callback delivery policy supports it.
       */
      throw error;
    }

    return {
      ResultCode: 0,
      ResultDesc: "Accepted",
    };
  }

  private verifyCallbackSecret(suppliedSecret: string): void {
    const configuredSecret = this.config.get("MPESA_CALLBACK_SECRET", {
      infer: true,
    });

    if (
      typeof configuredSecret !== "string" ||
      configuredSecret.length < 32 ||
      typeof suppliedSecret !== "string"
    ) {
      throw new UnauthorizedException("Invalid callback credentials");
    }

    const expected = Buffer.from(configuredSecret, "utf8");
    const supplied = Buffer.from(suppliedSecret, "utf8");

    if (
      expected.length !== supplied.length ||
      !timingSafeEqual(expected, supplied)
    ) {
      throw new UnauthorizedException("Invalid callback credentials");
    }
  }

  private verifyCallbackIp(req: Request): void {
    const configured = this.config.get("MPESA_CALLBACK_IPS", {
      infer: true,
    });

    if (!configured?.trim()) {
      return;
    }

    const allowedIps = configured
      .split(",")
      .map((ip) => ip.trim())
      .filter(Boolean);

    const remoteAddress = req.ip?.replace(/^::ffff:/, "");

    if (!remoteAddress || !allowedIps.includes(remoteAddress)) {
      this.logger.warn("Rejected M-Pesa callback from an unapproved IP");
      throw new UnauthorizedException("Callback source not allowed");
    }
  }
}
