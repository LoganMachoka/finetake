
import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    Logger,
    NotFoundException,
    ServiceUnavailableException,
  } from '@nestjs/common';
  import {
    CreatorPayoutStatus,
    Prisma,
    Role,
  } from '@prisma/client';
  import { AuthUser } from '../common/types';
  import { PrismaService } from '../prisma/prisma.service';
  import { MpesaService } from './mpesa.service';
  import { RequestCreatorPayoutDto } from './dto/request-creator-payout.dto';
import { ConfigService } from '@nestjs/config';
import { AuditService } from 'src/common/audit.service';
import { Env } from 'src/config/env';
import { ReconcileCreatorPayoutDto } from './dto/reconcile-creator-payout.dto';
  
  const RESERVED_PAYOUT_STATUSES: CreatorPayoutStatus[] = [
    'PENDING',
    'PROCESSING',
    'SUCCESS',
    // Keep reversed allocations reserved until reversal reconciliation
    // is implemented. This prevents accidentally paying the same funds twice.
    'REVERSED',
  ];
  

type B2cCallbackRecord = Record<string, unknown>;

function asRecord(value: unknown): B2cCallbackRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as B2cCallbackRecord)
    : null;
}

function callbackJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function callbackText(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function b2cCallbackData(body: unknown) {
  const root = asRecord(body);
  const result = asRecord(root?.Result);

  if (!result) return null;

  const parameters = asRecord(result.ResultParameters);
  const parameterList = Array.isArray(parameters?.ResultParameter)
    ? parameters.ResultParameter
    : [];

  let receipt: string | null = null;

  for (const item of parameterList) {
    const parameter = asRecord(item);

    if (parameter?.Key === 'TransactionReceipt') {
      receipt = callbackText(parameter.Value);
      break;
    }
  }

  return {
    conversationId: callbackText(result.ConversationID),
    originatorConversationId: callbackText(
      result.OriginatorConversationID,
    ),
    resultCode:
      typeof result.ResultCode === 'number'
        ? result.ResultCode
        : Number.NaN,
    resultDesc: callbackText(result.ResultDesc) ?? 'No result description',
    receipt,
    transactionId: callbackText(result.TransactionID),
  };
}


  @Injectable()
  export class CreatorPayoutsService {
    private readonly logger = new Logger(CreatorPayoutsService.name);
  
    constructor(
      private readonly prisma: PrismaService,
      private readonly mpesa: MpesaService,
      private readonly config: ConfigService<Env, true>,
      private readonly audit: AuditService,
    ) {}
  
    /**
     * Returns the photographer's available, reserved and paid earnings.
     *
     * Available = earned ledger entries - allocations already reserved
     * by payouts that must continue to count against the balance.
     */
    async getBalance(user: AuthUser) {
      this.assertPhotographer(user);
  
      const [earned, reserved, paid] = await Promise.all([
        this.prisma.ledgerEntry.aggregate({
          where: {
            beneficiary: user.id,
            type: 'CREATOR_EARNING',
          },
          _sum: { amountKes: true },
        }),
  
        this.prisma.creatorPayoutAllocation.aggregate({
          where: {
            ledgerEntry: {
              beneficiary: user.id,
              type: 'CREATOR_EARNING',
            },
            payout: {
              status: { in: RESERVED_PAYOUT_STATUSES },
            },
          },
          _sum: { amountKes: true },
        }),
  
        this.prisma.creatorPayout.aggregate({
          where: {
            creatorId: user.id,
            status: 'SUCCESS',
          },
          _sum: { amountKes: true },
        }),
      ]);
  
      const totalEarnedKes = earned._sum.amountKes ?? 0;
      const reservedKes = reserved._sum.amountKes ?? 0;
      const availableKes = Math.max(0, totalEarnedKes - reservedKes);
  
      return {
        currency: 'KES',
        totalEarnedKes,
        reservedKes,
        availableKes,
        totalPaidOutKes: paid._sum.amountKes ?? 0,
      };
    }
  
    /**
     * Requests withdrawal of all currently available earnings.
     *
     * The creator row is locked inside the transaction so two concurrent
     * requests cannot reserve the same ledger earnings.
     */
    async requestPayout(
      user: AuthUser,
      dto: RequestCreatorPayoutDto,
    ) {
      this.assertPhotographer(user);
  
      const phone = MpesaService.normalisePhone(dto.phone);
      const idempotencyKey = dto.idempotencyKey.trim();
  
      // Fast idempotency check before opening a transaction.
      const existing = await this.prisma.creatorPayout.findUnique({
        where: {
          creatorId_idempotencyKey: {
            creatorId: user.id,
            idempotencyKey,
          },
        },
      });
  
      if (existing) {
        if (existing.phone !== phone) {
          throw new ConflictException(
            'This idempotency key has already been used with another phone number',
          );
        }
  
        return this.payoutView(existing);
      }
  
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            // Serialize payout reservations for this creator.
            const lockedUsers = await tx.$queryRaw<Array<{ id: string }>>`
              SELECT "id"
              FROM "User"
              WHERE "id" = ${user.id}::uuid
              FOR UPDATE
            `;
  
            if (lockedUsers.length !== 1) {
              throw new NotFoundException('Creator account not found');
            }
  
            // Recheck idempotency after acquiring the lock.
            const duplicate = await tx.creatorPayout.findUnique({
              where: {
                creatorId_idempotencyKey: {
                  creatorId: user.id,
                  idempotencyKey,
                },
              },
            });
  
            if (duplicate) {
              if (duplicate.phone !== phone) {
                throw new ConflictException(
                  'This idempotency key has already been used with another phone number',
                );
              }
  
              return this.payoutView(duplicate);
            }
  
            // Get all successful creator earnings.
            const ledgerEntries = await tx.ledgerEntry.findMany({
              where: {
                beneficiary: user.id,
                type: 'CREATOR_EARNING',
              },
              select: {
                id: true,
                amountKes: true,
              },
              orderBy: {
                createdAt: 'asc',
              },
            });
  
            if (ledgerEntries.length === 0) {
              throw new BadRequestException(
                'You do not have any eligible earnings to withdraw',
              );
            }
  
            // Find amounts already reserved against each earning entry.
            const allocations = await tx.creatorPayoutAllocation.groupBy({
              by: ['ledgerEntryId'],
              where: {
                ledgerEntry: {
                  beneficiary: user.id,
                  type: 'CREATOR_EARNING',
                },
                payout: {
                  status: { in: RESERVED_PAYOUT_STATUSES },
                },
              },
              _sum: {
                amountKes: true,
              },
            });
  
            const allocatedByLedger = new Map(
              allocations.map((item) => [
                item.ledgerEntryId,
                item._sum.amountKes ?? 0,
              ]),
            );
  
            // Allocate only the unreserved balance of each ledger entry.
            const availableAllocations = ledgerEntries
              .map((entry) => ({
                ledgerEntryId: entry.id,
                amountKes: Math.max(
                  0,
                  entry.amountKes -
                    (allocatedByLedger.get(entry.id) ?? 0),
                ),
              }))
              .filter((item) => item.amountKes > 0);
  
            const amountKes = availableAllocations.reduce(
              (total, item) => total + item.amountKes,
              0,
            );
  
            if (!Number.isSafeInteger(amountKes) || amountKes < 1) {
              throw new BadRequestException(
                'You currently have no available earnings to withdraw',
              );
            }
  
            const payout = await tx.creatorPayout.create({
              data: {
                creatorId: user.id,
                phone,
                amountKes,
                idempotencyKey,
                status: 'PENDING',
                allocations: {
                  create: availableAllocations.map((item) => ({
                    ledgerEntryId: item.ledgerEntryId,
                    amountKes: item.amountKes,
                  })),
                },
              },
            });
  
            return this.payoutView(payout);
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            maxWait: 5000,
            timeout: 15000,
          },
        );
      } catch (error: unknown) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          const duplicate = await this.prisma.creatorPayout.findUnique({
            where: {
              creatorId_idempotencyKey: {
                creatorId: user.id,
                idempotencyKey,
              },
            },
          });
  
          if (duplicate && duplicate.phone === phone) {
            return this.payoutView(duplicate);
          }
  
          throw new ConflictException(
            'A duplicate payout request was detected. Check your payout history.',
          );
        }
  
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2034'
        ) {
          throw new ConflictException(
            'Your payout balance changed during this request. Please retry.',
          );
        }
  
        throw error;
      }
    }
  
    private assertPhotographer(user: AuthUser): void {
      if (user.role !== Role.PHOTOGRAPHER) {
        throw new ForbiddenException(
          'Only photographers can request creator payouts',
        );
      }
    }
  
    private payoutView(payout: {
      id: string;
      amountKes: number;
      phone: string;
      status: CreatorPayoutStatus;
      createdAt: Date;
      submittedAt: Date | null;
      completedAt: Date | null;
    }) {
      return {
        id: payout.id,
        amountKes: payout.amountKes,
        currency: 'KES',
        phone: payout.phone,
        status: payout.status,
        createdAt: payout.createdAt,
        submittedAt: payout.submittedAt,
        completedAt: payout.completedAt,
      };
    }

    async getPayoutHistory(user: AuthUser, cursor?: string) {
        this.assertPhotographer(user);
      
        const take = 20;
      
        const payouts = await this.prisma.creatorPayout.findMany({
          where: {
            creatorId: user.id,
          },
          orderBy: {
            createdAt: 'desc',
          },
          take: take + 1,
          ...(cursor
            ? {
                cursor: { id: cursor },
                skip: 1,
              }
            : {}),
          select: {
            id: true,
            amountKes: true,
            phone: true,
            status: true,
            createdAt: true,
            submittedAt: true,
            completedAt: true,
            mpesaReceipt: true,
            resultDesc: true,
          },
        });
      
        const hasMore = payouts.length > take;
        const items = hasMore ? payouts.slice(0, take) : payouts;
      
        return {
          items,
          nextCursor: hasMore ? items[items.length - 1].id : null,
          hasMore,
        };
      }

      async getPendingPayouts(user: AuthUser) {
        this.assertAdmin(user);
      
        const payouts = await this.prisma.creatorPayout.findMany({
          where: { status: 'PENDING' },
          orderBy: { createdAt: 'asc' },
          take: 100,
          select: {
            id: true,
            creatorId: true,
            phone: true,
            amountKes: true,
            status: true,
            createdAt: true,
            creator: {
              select: {
                id: true,
                displayName: true,
                handle: true,
              },
            },
          },
        });
      
        return {
          items: payouts,
          total: payouts.length,
        };
      }
      
      async processPayout(payoutId: string, admin: AuthUser) {
        this.assertAdmin(admin);
      
        if (!this.config.get('MPESA_B2C_ENABLED', { infer: true })) {
          throw new ServiceUnavailableException(
            'M-Pesa B2C processing is disabled',
          );
        }
      
        const payout = await this.prisma.creatorPayout.findUnique({
          where: { id: payoutId },
        });
      
        if (!payout) {
          throw new NotFoundException('Payout not found');
        }
      
        if (payout.status !== 'PENDING') {
          throw new ConflictException(
            `Payout cannot be processed from ${payout.status} status`,
          );
        }
      
        // Claim the payout before contacting Safaricom.
        const claimed = await this.prisma.creatorPayout.updateMany({
          where: {
            id: payoutId,
            status: 'PENDING',
          },
          data: {
            status: 'PROCESSING',
            requestAttempts: { increment: 1 },
            lastAttemptAt: new Date(),
            submittedAt: new Date(),
          },
        });
      
        if (claimed.count !== 1) {
          throw new ConflictException(
            'Another administrator has already claimed this payout',
          );
        }
      
        const base = this.config
          .get('MPESA_CALLBACK_BASE_URL', { infer: true })
          .replace(/\/+$/, '');
      
        const secret = this.config.get(
          'MPESA_CALLBACK_SECRET',
          { infer: true },
        );
      
        const resultUrl =
          `${base}/api/v1/payments/mpesa/b2c/result/${encodeURIComponent(secret)}`;
      
        const timeoutUrl =
          `${base}/api/v1/payments/mpesa/b2c/timeout/${encodeURIComponent(secret)}`;
      
        try {
          const response = await this.mpesa.b2cPayment(
            payout.phone,
            payout.amountKes,
            `Finetake payout ${payout.id.slice(0, 8)}`,
            'Creator earnings',
            resultUrl,
            timeoutUrl,
          );
      
          const updated = await this.prisma.creatorPayout.update({
            where: { id: payoutId },
            data: {
              conversationId: response.conversationId,
              originatorConversationId: response.originatorConversationId,
              rawResponse: {
                responseCode: response.responseCode,
                responseDescription: response.responseDescription,
              },
            },
          });
      
          await this.audit.log('CREATOR_PAYOUT_SUBMITTED', 'CreatorPayout', {
            actorId: admin.id,
            entityId: payoutId,
            meta: { amountKes: payout.amountKes },
          });
      
          return this.payoutView(updated);
        } catch (error: unknown) {
          // A network timeout is ambiguous. Never release the reservation or retry
          // automatically because Safaricom may already have accepted the transfer.
          const message =
            error instanceof Error ? error.message : 'Unknown B2C error';
      
          if (message.includes('MPESA_B2C_OUTCOME_UNKNOWN')) {
            throw error;
          }
      
          await this.prisma.creatorPayout.updateMany({
            where: {
              id: payoutId,
              status: 'PROCESSING',
              conversationId: null,
            },
            data: {
              status: 'FAILED',
              resultDesc: 'B2C request was rejected before acceptance',
            },
          });
      
          await this.audit.log('CREATOR_PAYOUT_SUBMISSION_FAILED', 'CreatorPayout', {
            actorId: admin.id,
            entityId: payoutId,
            meta: { amountKes: payout.amountKes },
          });
      
          throw error;
        }
      }
      
      private assertAdmin(user: AuthUser): void {
        if (user.role !== Role.SUPER_ADMIN) {
          throw new ForbiddenException(
            'Only the platform administrator can process payouts',
          );
        }
      }


  /**
   * Processes Safaricom's final B2C result callback.
   *
   * Only PROCESSING payouts can transition to SUCCESS or FAILED.
   * Repeated callbacks are safely ignored.
   */
  async handleB2cResult(body: unknown): Promise<void> {
    const callback = b2cCallbackData(body);

    if (
      !callback ||
      !Number.isInteger(callback.resultCode) ||
      (!callback.conversationId && !callback.originatorConversationId)
    ) {
      this.logger.warn('Ignored malformed M-Pesa B2C result callback');
      return;
    }

    const identifiers: Prisma.CreatorPayoutWhereInput[] = [];

    if (callback.conversationId) {
      identifiers.push({ conversationId: callback.conversationId });
    }

    if (callback.originatorConversationId) {
      identifiers.push({
        originatorConversationId: callback.originatorConversationId,
      });
    }

    const payout = await this.prisma.creatorPayout.findFirst({
      where: { OR: identifiers },
      select: {
        id: true,
        creatorId: true,
        status: true,
        amountKes: true,
      },
    });

    if (!payout) {
      this.logger.warn(
        'M-Pesa B2C result received for an unknown payout',
      );
      return;
    }

    const successful = callback.resultCode === 0;
    const receipt = callback.receipt ?? callback.transactionId;

    const update = await this.prisma.creatorPayout.updateMany({
      where: {
        id: payout.id,
        status: 'PROCESSING',
      },
      data: {
        status: successful ? 'SUCCESS' : 'FAILED',
        resultCode: callback.resultCode,
        resultDesc: callback.resultDesc.slice(0, 500),
        mpesaReceipt: successful ? receipt : null,
        rawResult: callbackJson(body),
        completedAt: new Date(),
      },
    });

    // Duplicate or late callbacks must never overwrite a final status.
    if (update.count === 0) {
      this.logger.log(
        `Ignored duplicate or late B2C callback for payout ${payout.id}`,
      );
      return;
    }

    await this.audit.log(
      successful ? 'CREATOR_PAYOUT_SUCCESS' : 'CREATOR_PAYOUT_FAILED',
      'CreatorPayout',
      {
        entityId: payout.id,
        meta: {
          amountKes: payout.amountKes,
          resultCode: callback.resultCode,
          resultDesc: callback.resultDesc,
          receipt,
        },
      },
    );

    this.logger.log(
      `B2C payout ${payout.id} finalized: ${successful ? 'SUCCESS' : 'FAILED'}`,
    );
  }

  /**
   * A timeout is not proof that a transfer failed.
   * Keep the payout PROCESSING and its funds reserved.
   */
  async handleB2cTimeout(body: unknown): Promise<void> {
    const callback = b2cCallbackData(body);

    if (
      !callback ||
      (!callback.conversationId && !callback.originatorConversationId)
    ) {
      this.logger.warn('Ignored malformed M-Pesa B2C timeout callback');
      return;
    }

    const identifiers: Prisma.CreatorPayoutWhereInput[] = [];

    if (callback.conversationId) {
      identifiers.push({ conversationId: callback.conversationId });
    }

    if (callback.originatorConversationId) {
      identifiers.push({
        originatorConversationId: callback.originatorConversationId,
      });
    }

    const payout = await this.prisma.creatorPayout.findFirst({
      where: { OR: identifiers },
      select: { id: true, status: true },
    });

    if (!payout) {
      this.logger.warn('B2C timeout received for an unknown payout');
      return;
    }

    await this.prisma.creatorPayout.updateMany({
      where: {
        id: payout.id,
        status: 'PROCESSING',
      },
      data: {
        rawTimeout: callbackJson(body),
      },
    });

    this.logger.warn(
      `B2C timeout received for payout ${payout.id}; payout remains reserved for reconciliation`,
    );
  }


  /**
   * Lists payouts still awaiting a final Safaricom result.
   * These must be investigated before any retry is considered.
   */
  async getProcessingPayouts(user: AuthUser) {
    this.assertAdmin(user);

    const payouts = await this.prisma.creatorPayout.findMany({
      where: { status: 'PROCESSING' },
      orderBy: { lastAttemptAt: 'asc' },
      take: 100,
      select: {
        id: true,
        creatorId: true,
        phone: true,
        amountKes: true,
        status: true,
        conversationId: true,
        originatorConversationId: true,
        resultDesc: true,
        lastAttemptAt: true,
        submittedAt: true,
        createdAt: true,
        creator: {
          select: {
            id: true,
            displayName: true,
            handle: true,
          },
        },
      },
    });

    return {
      count: payouts.length,
      payouts,
    };
  }

  /**
   * Manually resolves an ambiguous payout after independent
   * confirmation from Safaricom.
   *
   * Never call this method based only on a timeout notification.
   */
  async reconcilePayout(
    payoutId: string,
    admin: AuthUser,
    dto: ReconcileCreatorPayoutDto,
  ) {
    this.assertAdmin(admin);
    if (dto.outcome === 'SUCCESS' && !dto.mpesaReceipt?.trim()) {
      throw new BadRequestException(
        'An M-Pesa receipt is required to confirm a successful payout',
      );
    }

    if (!dto.confirmationReference?.trim()) {
      throw new BadRequestException(
        'Provide the Safaricom confirmation reference used during reconciliation',
      );
    }

    const payout = await this.prisma.creatorPayout.findUnique({
      where: { id: payoutId },
      select: {
        id: true,
        status: true,
        amountKes: true,
        creatorId: true,
      },
    });

    if (!payout) {
      throw new NotFoundException('Payout not found');
    }

    if (payout.status !== 'PROCESSING') {
      throw new ConflictException(
        `Only PROCESSING payouts can be reconciled. Current status: ${payout.status}`,
      );
    }

    const successful = dto.outcome === 'SUCCESS';

    try {
      const updated = await this.prisma.creatorPayout.updateMany({
        where: {
          id: payoutId,
          status: 'PROCESSING',
        },
        data: {
          status: successful ? 'SUCCESS' : 'FAILED',
          mpesaReceipt: successful ? dto.mpesaReceipt!.trim() : null,
          resultDesc: (
            `Manually reconciled by administrator. ${dto.confirmationReference.trim()}`
          ).slice(0, 500),
          completedAt: new Date(),
          rawResult: {
            reconciliation: {
              administratorId: admin.id,
              outcome: dto.outcome,
              confirmationReference: dto.confirmationReference.trim(),
              reconciledAt: new Date().toISOString(),
            },
          },
        },
      });

      if (updated.count !== 1) {
        throw new ConflictException(
          'Payout status changed during reconciliation. Refresh and investigate again.',
        );
      }
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'This M-Pesa receipt is already associated with another payout',
        );
      }

      throw error;
    }

    await this.audit.log(
      successful
        ? 'CREATOR_PAYOUT_MANUALLY_CONFIRMED_SUCCESS'
        : 'CREATOR_PAYOUT_MANUALLY_CONFIRMED_FAILED',
      'CreatorPayout',
      {
        actorId: admin.id,
        entityId: payoutId,
        meta: {
          amountKes: payout.amountKes,
          outcome: dto.outcome,
          mpesaReceipt: dto.mpesaReceipt ?? null,
          confirmationReference: dto.confirmationReference,
        },
      },
    );

    return {
      message: successful
        ? 'Payout reconciled as successful'
        : 'Payout reconciled as failed; allocated earnings are available again',
      payoutId,
      status: dto.outcome,
    };
  }


  }
  