import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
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
// STK requests older than this are considered dead even if we never got a callback.
const STK_EXPIRY_MS = 5 * 60_000;
// Window within which we consider an existing INITIATED/PENDING payment "in flight" for the same photo.
const IN_FLIGHT_WINDOW_MS = 120_000;

@Injectable()
export class PaymentsService {
  private readonly log = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mpesa: MpesaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async payForPhoto(user: AuthUser, dto: PayForPhotoDto) {
    // Price is ALWAYS taken from the server-side record, never from the client.
    // Owner is reached via gallery.ownerId (Photo no longer carries ownerId).
    const photo = await this.prisma.photo.findFirst({
      where: { id: dto.photoId, gallery: { isPublished: true } },
      select: {
        id: true,
        priceKes: true,
        gallery: { select: { ownerId: true } },
      },
    });
    if (!photo) throw new NotFoundException('Photo not found');
    if (photo.gallery.ownerId === user.id) {
      throw new BadRequestException('You own this photo');
    }
    if (
      await this.prisma.photoPurchase.findUnique({
        where: { userId_photoId: { userId: user.id, photoId: photo.id } },
        select: { id: true },
      })
    ) {
      throw new ConflictException('You have already unlocked this photo');
    }

    // Replay protection: same idempotency key => same result, never a new STK push.
    const prior = await this.prisma.payment.findUnique({
      where: {
        userId_idempotencyKey: {
          userId: user.id,
          idempotencyKey: dto.idempotencyKey ?? '',
        },
      },
    });
    if (prior) return this.view(prior);

    const inFlight = await this.prisma.payment.findFirst({
      where: {
        userId: user.id,
        photoId: photo.id,
        status: { in: OPEN },
        createdAt: { gt: new Date(Date.now() - IN_FLIGHT_WINDOW_MS) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (inFlight) return this.view(inFlight);

    const pct = this.config.get('PLATFORM_COMMISSION_PERCENT', { infer: true });
    const fee = Math.floor((photo.priceKes * pct) / 100);
    const phone = MpesaService.normalisePhone(dto.phone);
    const expiresAt = new Date(Date.now() + STK_EXPIRY_MS);

    let payment: Payment;
    try {
      payment = await this.prisma.payment.create({
        data: {
          userId: user.id,
          purpose: 'PHOTO_PURCHASE',
          photoId: photo.id,
          amountKes: photo.priceKes,
          platformFeeKes: fee,
          creatorEarningKes: photo.priceKes - fee,
          phone,
          idempotencyKey: dto.idempotencyKey ?? '',
          expiresAt,
        },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Duplicate payment request');
      }
      throw e;
    }

    try {
      const r = await this.mpesa.stkPush(
        phone,
        payment.amountKes,
        `FT${payment.id.slice(0, 8)}`,
        'Photo unlock',
      );
      payment = await this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'PENDING',
          merchantRequestId: r.merchantRequestId,
          checkoutRequestId: r.checkoutRequestId,
        },
      });
    } catch (e) {
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'FAILED',
          resultDesc: 'STK push could not be initiated',
          completedAt: new Date(),
        },
      });
      throw e;
    }

    await this.audit.log('PAYMENT_INITIATED', 'Payment', {
      actorId: user.id,
      entityId: payment.id,
      meta: { amountKes: payment.amountKes },
    });
    return this.view(payment);
  }

  async status(user: AuthUser, id: string) {
    const p = await this.prisma.payment.findFirst({
      where: { id, userId: user.id },
    });
    if (!p) throw new NotFoundException('Payment not found');
    return this.view(p);
  }

  /** Callback from Safaricom. Always acknowledged; state changes are idempotent and verified. */
  async handleCallback(body: any) {
    const cb = body?.Body?.stkCallback;
    const checkoutId: unknown = cb?.CheckoutRequestID;
    if (typeof checkoutId !== 'string') return;

    const payment = await this.prisma.payment.findUnique({
      where: { checkoutRequestId: checkoutId },
    });
    if (!payment || !OPEN.includes(payment.status)) return; // unknown or already final => no-op

    const code = Number(cb.ResultCode);
    const items: Array<{ Name: string; Value?: string | number }> =
      cb.CallbackMetadata?.Item ?? [];
    const meta = (n: string) => items.find((i) => i.Name === n)?.Value;
    const status = RESULT_MAP[code] ?? 'FAILED';

    if (status === 'SUCCESS') {
      if (Number(meta('Amount')) !== payment.amountKes) {
        this.log.error(`Amount mismatch on payment ${payment.id}`);
        await this.audit.log('PAYMENT_AMOUNT_MISMATCH', 'Payment', {
          entityId: payment.id,
        });
        return;
      }
      // Never trust the callback alone: confirm with Daraja before unlocking anything.
      const verified = await this.mpesa.stkQuery(checkoutId);
      if (!verified || verified.resultCode !== 0) {
        this.log.warn(
          `Callback success not confirmed by STK query for ${payment.id}; reconciliation will retry`,
        );
        return;
      }
    }

    const receipt =
      status === 'SUCCESS'
        ? String(meta('MpesaReceiptNumber') ?? '') || undefined
        : undefined;

    await this.finalize(
      payment,
      status,
      code,
      String(cb.ResultDesc ?? ''),
      receipt,
    );
  }

  /**
   * Atomically moves a payment to a final state exactly once (guards against
   * duplicate callbacks and races). On SUCCESS, records the purchase + ledger
   * entries in the same transaction.
   */
  private async finalize(
    payment: Payment,
    status: PaymentStatus,
    resultCode: number,
    resultDesc: string,
    receipt?: string,
  ) {
    try {
      await this.prisma.$transaction(
        async (tx) => {
          // Claim the payment: only one caller can flip it out of OPEN.
          const claimed = await tx.payment.updateMany({
            where: { id: payment.id, status: { in: OPEN } },
            data: {
              status,
              resultCode,
              resultDesc: resultDesc.slice(0, 255),
              mpesaReceipt: receipt,
              completedAt: new Date(),
            },
          });
          if (claimed.count !== 1) return;
          if (status !== 'SUCCESS' || !payment.photoId) return;

          // Owner is reached via gallery, matching the schema change.
          const photo = await tx.photo.findUniqueOrThrow({
            where: { id: payment.photoId },
            select: { gallery: { select: { ownerId: true } } },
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
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (e) {
      // A unique violation on PhotoPurchase means the user already owns it;
      // the payment flip in the same tx was rolled back, so it stays OPEN and
      // a later retry can complete it. Log loudly; do not rethrow to the caller
      // (callback must always ack, cron retries on its own).
      this.log.error(
        `finalize failed for ${payment.id}: ${e instanceof Error ? e.message : e}`,
      );
      return;
    }

    await this.audit.log(`PAYMENT_${status}`, 'Payment', {
      entityId: payment.id,
      meta: { resultCode },
    });
  }

  /** Reconciliation: resolve payments whose callback never arrived. */
  @Cron(CronExpression.EVERY_30_SECONDS)
  async reconcile() {
    const stale = await this.prisma.payment.findMany({
      where: {
        status: { in: OPEN },
        createdAt: { lt: new Date(Date.now() - 60_000) },
      },
      take: 25,
      orderBy: { createdAt: 'asc' },
    });

    for (const p of stale) {
      const ageMs = Date.now() - p.createdAt.getTime();
      const r = p.checkoutRequestId
        ? await this.mpesa.stkQuery(p.checkoutRequestId).catch(() => null)
        : null;

      if (r) {
        await this.finalize(
          p,
          RESULT_MAP[r.resultCode] ?? 'FAILED',
          r.resultCode,
          r.resultDesc,
        );
      } else if (ageMs > STK_EXPIRY_MS) {
        await this.finalize(
          p,
          'EXPIRED',
          1037,
          'No response from M-Pesa within the allowed time',
        );
      }
    }
  }

  private view(p: Payment) {
    return {
      id: p.id,
      status: p.status,
      amountKes: p.amountKes,
      photoId: p.photoId,
      message: p.resultDesc,
      mpesaReceipt: p.mpesaReceipt,
      createdAt: p.createdAt,
      completedAt: p.completedAt,
    };
  }
}