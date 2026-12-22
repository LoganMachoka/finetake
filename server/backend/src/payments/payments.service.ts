
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Payment, PaymentStatus, Prisma } from '@prisma/client';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/types';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { PayForPhotoDto } from './dto/payments.dto';
import { MpesaService } from './mpesa.service';

const OPEN: PaymentStatus[] = ['INITIATED', 'PENDING'];

const RESULT_MAP: Record<number, PaymentStatus> = {
  0: 'SUCCESS',
  1032: 'CANCELLED',
  1037: 'EXPIRED',
};

const STK_EXPIRY_MS = 5 * 60_000;
const IN_FLIGHT_WINDOW_MS = 120_000;
const RECONCILIATION_BATCH_SIZE = 25;
const RECONCILIATION_CONCURRENCY = 5;

@Injectable()
export class PaymentsService {
  private readonly log = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mpesa: MpesaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Starts a photo purchase.
   *
   * The price is always obtained from the database. A client cannot supply
   * or override the purchase amount.
   */
  async payForPhoto(user: AuthUser, dto: PayForPhotoDto) {
    const phone = MpesaService.normalisePhone(dto.phone);
    const idempotencyKey = dto.idempotencyKey;

    if (!idempotencyKey) {
      throw new BadRequestException('Idempotency key is required');
    }

    // A retry must return the original payment, not initiate another STK push.
    const prior = await this.prisma.payment.findUnique({
      where: {
        userId_idempotencyKey: {
          userId: user.id,
          idempotencyKey,
        },
      },
    });

    if (prior) {
      if (prior.photoId !== dto.photoId || prior.phone !== phone) {
        throw new ConflictException(
          'This idempotency key has already been used for a different payment request',
        );
      }

      return this.view(prior);
    }

    const photo = await this.prisma.photo.findFirst({
      where: {
        id: dto.photoId,
        gallery: { isPublished: true },
      },
      select: {
        id: true,
        priceKes: true,
        gallery: {
          select: { ownerId: true },
        },
      },
    });

    if (!photo) {
      throw new NotFoundException('Photo not found');
    }

    if (photo.gallery.ownerId === user.id) {
      throw new BadRequestException('You own this photo');
    }

    const existingPurchase = await this.prisma.photoPurchase.findUnique({
      where: {
        userId_photoId: {
          userId: user.id,
          photoId: photo.id,
        },
      },
      select: { id: true },
    });

    if (existingPurchase) {
      throw new ConflictException('You have already unlocked this photo');
    }

    // Avoid sending multiple prompts when concurrent requests use different
    // idempotency keys for the same photo.
    const inFlight = await this.prisma.payment.findFirst({
      where: {
        userId: user.id,
        photoId: photo.id,
        status: { in: OPEN },
        createdAt: {
          gt: new Date(Date.now() - IN_FLIGHT_WINDOW_MS),
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (inFlight) {
      throw new ConflictException(
        'A payment for this photo is already in progress. Check its status before retrying.',
      );
    }

    const commissionPercent = Number(
      this.config.get('PLATFORM_COMMISSION_PERCENT', { infer: true }),
    );

    if (
      !Number.isFinite(commissionPercent) ||
      commissionPercent < 0 ||
      commissionPercent > 100
    ) {
      this.log.error('PLATFORM_COMMISSION_PERCENT is invalid');

      throw new BadGatewayException(
        'Payment configuration is temporarily unavailable',
      );
    }

    if (!Number.isSafeInteger(photo.priceKes) || photo.priceKes < 1) {
      throw new BadRequestException(
        'This photo does not have a valid purchase price',
      );
    }

    const platformFeeKes = Math.floor(
      (photo.priceKes * commissionPercent) / 100,
    );

    const creatorEarningKes = photo.priceKes - platformFeeKes;
    const expiresAt = new Date(Date.now() + STK_EXPIRY_MS);

    let payment: Payment;

    try {
      payment = await this.prisma.payment.create({
        data: {
          userId: user.id,
          purpose: 'PHOTO_PURCHASE',
          photoId: photo.id,
          amountKes: photo.priceKes,
          platformFeeKes,
          creatorEarningKes,
          phone,
          idempotencyKey,
          expiresAt,
        },
      });
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Another concurrent request may have inserted the same key.
        const existing = await this.prisma.payment.findUnique({
          where: {
            userId_idempotencyKey: {
              userId: user.id,
              idempotencyKey,
            },
          },
        });

        if (existing) {
          if (existing.photoId !== photo.id || existing.phone !== phone) {
            throw new ConflictException(
              'This idempotency key has already been used for a different payment request',
            );
          }

          return this.view(existing);
        }

        throw new ConflictException(
          'A duplicate payment request was detected. Check payment status before retrying.',
        );
      }

      throw error;
    }

    /*
     * The database record is created before contacting Safaricom.
     *
     * A network timeout does not prove that Safaricom rejected the request.
     * Keep ambiguous requests open for reconciliation instead of falsely
     * marking them failed.
     */
    try {
      const result = await this.mpesa.stkPush(
        phone,
        payment.amountKes,
        `FT${payment.id.slice(0, 8)}`,
        'Photo unlock',
      );

      payment = await this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'PENDING',
          merchantRequestId: result.merchantRequestId,
          checkoutRequestId: result.checkoutRequestId,
        },
      });
    } catch (error: unknown) {
      if (this.isDefiniteStkRejection(error)) {
        payment = await this.prisma.payment.update({
          where: { id: payment.id, status: 'INITIATED' },
          data: {
            status: 'FAILED',
            resultDesc: 'M-Pesa rejected the STK request',
            completedAt: new Date(),
          },
        });

        await this.audit.log('PAYMENT_INITIATION_FAILED', 'Payment', {
          actorId: user.id,
          entityId: payment.id,
          meta: { amountKes: payment.amountKes },
        });

        throw error;
      }

      // Leave the payment INITIATED. Do not issue another STK push on retry.
      await this.prisma.payment.updateMany({
        where: {
          id: payment.id,
          status: 'INITIATED',
        },
        data: {
          resultDesc:
            'M-Pesa request outcome is unknown; reconciliation required',
        },
      });

      this.log.warn(
        `STK outcome is unknown for payment ${payment.id}; reconciliation required`,
      );

      await this.audit.log('PAYMENT_OUTCOME_UNKNOWN', 'Payment', {
        actorId: user.id,
        entityId: payment.id,
        meta: { amountKes: payment.amountKes },
      });

      const current = await this.prisma.payment.findUnique({
        where: { id: payment.id },
      });

      return this.view(current ?? payment);
    }

    await this.audit.log('PAYMENT_INITIATED', 'Payment', {
      actorId: user.id,
      entityId: payment.id,
      meta: { amountKes: payment.amountKes },
    });

    return this.view(payment);
  }

  async status(user: AuthUser, id: string) {
    const payment = await this.prisma.payment.findFirst({
      where: {
        id,
        userId: user.id,
      },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    return this.view(payment);
  }

  /**
   * Safaricom callback handler.
   *
   * Repeated callbacks are safe: finalization claims the payment atomically.
   */
  async handleCallback(body: unknown): Promise<void> {
    const root = this.asRecord(body);
    const callbackBody = this.asRecord(root?.Body);
    const callback = this.asRecord(callbackBody?.stkCallback);

    if (!callback) {
      this.log.warn('Received an invalid M-Pesa callback payload');
      return;
    }

    const checkoutRequestId = callback.CheckoutRequestID;

    if (typeof checkoutRequestId !== 'string') {
      this.log.warn('M-Pesa callback has no CheckoutRequestID');
      return;
    }

    const payment = await this.prisma.payment.findUnique({
      where: { checkoutRequestId },
    });

    if (!payment) {
      this.log.warn('M-Pesa callback did not match a stored payment');
      return;
    }

    if (!OPEN.includes(payment.status)) {
      return;
    }

    const resultCode = Number(callback.ResultCode);

    if (!Number.isSafeInteger(resultCode)) {
      this.log.warn(`Invalid callback result code for payment ${payment.id}`);
      return;
    }

    // Persist the callback for support and reconciliation investigations.
    await this.prisma.payment.updateMany({
      where: {
        id: payment.id,
        status: { in: OPEN },
      },
      data: {
        rawCallback: body as Prisma.InputJsonValue,
      },
    });

    const items = this.callbackItems(callback.CallbackMetadata);
    const getItem = (name: string) =>
      items.find((item) => item.Name === name)?.Value;

    const resultDesc =
      typeof callback.ResultDesc === 'string'
        ? callback.ResultDesc
        : 'M-Pesa returned no result description';

    const status = RESULT_MAP[resultCode] ?? 'FAILED';

    let receipt: string | undefined;

    if (status === 'SUCCESS') {
      const callbackAmount = Number(getItem('Amount'));
      const receiptValue = getItem('MpesaReceiptNumber');

      if (
        !Number.isFinite(callbackAmount) ||
        callbackAmount !== payment.amountKes ||
        typeof receiptValue !== 'string' ||
        receiptValue.trim().length === 0
      ) {
        this.log.error(
          `Invalid amount or receipt in successful callback for payment ${payment.id}`,
        );

        await this.audit.log('PAYMENT_CALLBACK_VALIDATION_FAILED', 'Payment', {
          entityId: payment.id,
          meta: { resultCode },
        });

        return;
      }

      /*
       * Verify successful callbacks with Daraja before unlocking a photo.
       * If verification is unavailable, reconciliation can retry later.
       */
      let verified;

      try {
        verified = await this.mpesa.stkQuery(checkoutRequestId);
      } catch (error: unknown) {
        this.log.warn(
          `Could not verify callback for payment ${payment.id}: ${this.errorMessage(error)}`,
        );

        return;
      }

      if (!verified || verified.resultCode !== 0) {
        this.log.warn(
          `Successful callback not yet confirmed for payment ${payment.id}`,
        );

        return;
      }

      receipt = receiptValue.trim();
    }

    await this.finalize(
      payment,
      status,
      resultCode,
      resultDesc,
      receipt,
    );
  }

  /**
   * Atomically claims an open payment and, for successful payments, creates
   * the photo unlock and ledger entries in the same database transaction.
   */
  private async finalize(
    payment: Payment,
    status: PaymentStatus,
    resultCode: number,
    resultDesc: string,
    receipt?: string,
  ): Promise<void> {
    if (!OPEN.includes(payment.status)) {
      return;
    }

    if (status === 'SUCCESS' && !receipt) {
      this.log.error(
        `Refusing to finalize successful payment ${payment.id} without an M-Pesa receipt`,
      );
      return;
    }

    try {
      await this.withTransactionRetry(async () => {
        await this.prisma.$transaction(
          async (tx) => {
            const claimed = await tx.payment.updateMany({
              where: {
                id: payment.id,
                status: { in: OPEN },
              },
              data: {
                status,
                resultCode,
                resultDesc: resultDesc.slice(0, 255),
                ...(receipt ? { mpesaReceipt: receipt } : {}),
                completedAt: new Date(),
              },
            });

            // Another callback or reconciliation worker won the race.
            if (claimed.count !== 1) {
              return;
            }

            if (status !== 'SUCCESS' || !payment.photoId) {
              return;
            }

            const photo = await tx.photo.findUniqueOrThrow({
              where: { id: payment.photoId },
              select: {
                gallery: {
                  select: { ownerId: true },
                },
              },
            });

            await tx.photoPurchase.create({
              data: {
                userId: payment.userId,
                photoId: payment.photoId,
                paymentId: payment.id,
              },
            });

            await tx.ledgerEntry.createMany({
              data: [
                {
                  paymentId: payment.id,
                  beneficiary: 'PLATFORM',
                  type: 'PAYMENT_RECEIVED',
                  amountKes: payment.amountKes,
                },
                {
                  paymentId: payment.id,
                  beneficiary: 'PLATFORM',
                  type: 'PLATFORM_FEE',
                  amountKes: payment.platformFeeKes,
                },
                {
                  paymentId: payment.id,
                  beneficiary: photo.gallery.ownerId,
                  type: 'CREATOR_EARNING',
                  amountKes: payment.creatorEarningKes,
                },
              ],
            });
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          },
        );
      });
    } catch (error: unknown) {
      this.log.error(
        `Payment finalization failed for ${payment.id}: ${this.errorMessage(error)}`,
      );

      // The transaction rolls back as a unit. Leave the payment retryable
      // rather than acknowledging an incomplete successful purchase.
      await this.audit.log('PAYMENT_FINALIZATION_FAILED', 'Payment', {
        entityId: payment.id,
        meta: { resultCode },
      });

      return;
    }

    await this.audit.log(`PAYMENT_${status}`, 'Payment', {
      entityId: payment.id,
      meta: { resultCode },
    });
  }

  /**
   * Reconciles payments whose callbacks may have been delayed or lost.
   * Small concurrent batches avoid making 25 sequential network calls.
   */
  @Cron(CronExpression.EVERY_30_SECONDS)
  async reconcile(): Promise<void> {
    const stale = await this.prisma.payment.findMany({
      where: {
        status: { in: OPEN },
        createdAt: {
          lt: new Date(Date.now() - 60_000),
        },
      },
      take: RECONCILIATION_BATCH_SIZE,
      orderBy: { createdAt: 'asc' },
    });

    for (
      let index = 0;
      index < stale.length;
      index += RECONCILIATION_CONCURRENCY
    ) {
      const batch = stale.slice(
        index,
        index + RECONCILIATION_CONCURRENCY,
      );

      await Promise.allSettled(
        batch.map((payment) => this.reconcileOne(payment)),
      );
    }
  }

  private async reconcileOne(payment: Payment): Promise<void> {
    // Avoid concurrent cron instances querying the same payment repeatedly.
    const claimed = await this.prisma.payment.updateMany({
      where: {
        id: payment.id,
        status: { in: OPEN },
        OR: [
          { lastQueriedAt: null },
          {
            lastQueriedAt: {
              lt: new Date(Date.now() - 25_000),
            },
          },
        ],
      },
      data: {
        lastQueriedAt: new Date(),
        queryAttempts: { increment: 1 },
      },
    });

    if (claimed.count !== 1) {
      return;
    }

    if (payment.checkoutRequestId) {
      let result;

      try {
        result = await this.mpesa.stkQuery(payment.checkoutRequestId);
      } catch (error: unknown) {
        this.log.warn(
          `Reconciliation query failed for ${payment.id}: ${this.errorMessage(error)}`,
        );

        result = null;
      }

      if (result) {
        const mappedStatus = RESULT_MAP[result.resultCode];

        if (mappedStatus) {
          if (mappedStatus === 'SUCCESS') {
            // A query result alone does not provide the receipt required
            // for the successful purchase transaction. Wait for callback.
            return;
          }

          await this.finalize(
            payment,
            mappedStatus,
            result.resultCode,
            result.resultDesc,
          );

          return;
        }

        // Do not interpret an unrecognized result as success or failure.
        if (result.resultCode !== 0) {
          await this.finalize(
            payment,
            'FAILED',
            result.resultCode,
            result.resultDesc,
          );

          return;
        }

        // Query code 0 confirms success, but a receipt is still required.
        // The callback is expected to carry it; retain the payment for retry.
        return;
      }
    }

    const ageMs = Date.now() - payment.createdAt.getTime();

    if (ageMs > STK_EXPIRY_MS) {
      /*
       * Payments with no CheckoutRequestID cannot be queried directly.
       * Expiry here is operational cleanup, not proof that Safaricom never
       * charged the customer. Investigate ambiguous cases before refunds.
       */
      await this.finalize(
        payment,
        'EXPIRED',
        1037,
        'Payment could not be confirmed within the allowed time',
      );
    }
  }

  private async withTransactionRetry<T>(
    operation: () => Promise<T>,
  ): Promise<T> {
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await operation();
      } catch (error: unknown) {
        const retryable =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2034';

        if (!retryable || attempt === maxAttempts) {
          throw error;
        }

        // Short bounded backoff for serialization/deadlock conflicts.
        await new Promise((resolve) =>
          setTimeout(resolve, 25 * attempt),
        );
      }
    }

    throw new Error('Transaction retry limit reached');
  }

  private isDefiniteStkRejection(error: unknown): boolean {
    if (!(error instanceof HttpException)) {
      return false;
    }

    const response = error.getResponse();

    if (!response || typeof response !== 'object') {
      return false;
    }

    return (
      'code' in response &&
      (response as { code?: unknown }).code === 'MPESA_STK_REJECTED'
    );
  }

  private callbackItems(
    metadata: unknown,
  ): Array<{ Name: string; Value?: string | number }> {
    const record = this.asRecord(metadata);
    const items = record?.Item;

    if (!Array.isArray(items)) {
      return [];
    }

    return items.filter(
      (item): item is { Name: string; Value?: string | number } => {
        const record = this.asRecord(item);

        return (
          typeof record?.Name === 'string' &&
          (record.Value === undefined ||
            typeof record.Value === 'string' ||
            typeof record.Value === 'number')
        );
      },
    );
  }

  private asRecord(value: unknown): Record<string, unknown> | null {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return null;
    }

    return value as Record<string, unknown>;
  }

  private errorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }

    return String(error);
  }

  private view(payment: Payment) {
    return {
      id: payment.id,
      status: payment.status,
      amountKes: payment.amountKes,
      photoId: payment.photoId,
      message: payment.resultDesc,
      mpesaReceipt: payment.mpesaReceipt,
      createdAt: payment.createdAt,
      completedAt: payment.completedAt,
    };
  }
}
