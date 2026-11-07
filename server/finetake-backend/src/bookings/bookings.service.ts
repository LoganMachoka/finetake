import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    NotFoundException,
  } from '@nestjs/common';
  import {
    BookingStatus,
    Prisma,
    Role,
  } from '@prisma/client';
  import { randomBytes } from 'crypto';
  
  import { PrismaService } from '../prisma/prisma.service';
  import { AuthUser } from '../common/types';
  import { CreateBookingDto } from './dto/create-booking.dto';
  import { ListBookingsQueryDto } from './dto/list-bookings-query.dto';
  
  const ACTIVE_BOOKING_STATUSES: BookingStatus[] = [
    BookingStatus.PENDING,
    BookingStatus.ACCEPTED,
    BookingStatus.AWAITING_PAYMENT,
    BookingStatus.CONFIRMED,
    BookingStatus.IN_PROGRESS,
  ];
  
  const CUSTOMER_CANCELLABLE_STATUSES: BookingStatus[] = [
    BookingStatus.PENDING,
    BookingStatus.ACCEPTED,
  ];
  
  @Injectable()
  export class BookingsService {
    constructor(private readonly prisma: PrismaService) {}
  
    private createReference(): string {
      return `FT-${Date.now().toString(36).toUpperCase()}-${randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;
    }
  
    private ensureCustomer(user: AuthUser): void {
      if (user.role !== Role.CUSTOMER) {
        throw new ForbiddenException('Only customers can create bookings.');
      }
    }
  
    private ensurePhotographer(user: AuthUser): void {
      if (user.role !== Role.PHOTOGRAPHER) {
        throw new ForbiddenException('Photographer access required.');
      }
    }
  
    private async getOwnedBooking(
      bookingId: string,
      user: AuthUser,
    ) {
      const booking = await this.prisma.booking.findUnique({
        where: { id: bookingId },
        include: {
          service: true,
          package: true,
          customer: {
            select: {
              id: true,
              handle: true,
              displayName: true,
            },
          },
          photographer: {
            select: {
              id: true,
              handle: true,
              displayName: true,
            },
          },
          history: {
            orderBy: { createdAt: 'asc' },
          },
        },
      });
  
      if (!booking) {
        throw new NotFoundException('Booking not found.');
      }
  
      const isCustomer = booking.customerId === user.id;
      const isPhotographer = booking.photographerId === user.id;
      const isAdmin = user.role === Role.SUPER_ADMIN;
  
      if (!isCustomer && !isPhotographer && !isAdmin) {
        throw new NotFoundException('Booking not found.');
      }
  
      return booking;
    }
  
    private async transitionBooking(
      tx: Prisma.TransactionClient,
      params: {
        bookingId: string;
        changedById: string;
        fromStatuses: BookingStatus[];
        toStatus: BookingStatus;
        reason?: string;
        extraData?: Prisma.BookingUpdateManyMutationInput;
      },
    ) {
      const existing = await tx.booking.findUnique({
        where: { id: params.bookingId },
        select: {
          id: true,
          status: true,
        },
      });
  
      if (!existing || !params.fromStatuses.includes(existing.status)) {
        throw new ConflictException(
          'This booking can no longer be updated in its current state.',
        );
      }
  
      const result = await tx.booking.updateMany({
        where: {
          id: params.bookingId,
          status: { in: params.fromStatuses },
        },
        data: {
          status: params.toStatus,
          ...params.extraData,
        },
      });
  
      if (result.count !== 1) {
        throw new ConflictException(
          'The booking was updated by another request. Refresh and try again.',
        );
      }
  
      await tx.bookingStatusHistory.create({
        data: {
          bookingId: params.bookingId,
          changedById: params.changedById,
          fromStatus: existing.status,
          toStatus: params.toStatus,
          reason: params.reason,
        },
      });
  
      return tx.booking.findUnique({
        where: { id: params.bookingId },
      });
    }
  
    async create(user: AuthUser, dto: CreateBookingDto) {
      this.ensureCustomer(user);
  
      const startAt = new Date(dto.startAt);
      const now = new Date();
  
      if (Number.isNaN(startAt.getTime()) || startAt <= now) {
        throw new BadRequestException(
          'The booking start time must be in the future.',
        );
      }
  
      const maximumBookingDate = new Date(
        now.getTime() + 365 * 24 * 60 * 60 * 1000,
      );
  
      if (startAt > maximumBookingDate) {
        throw new BadRequestException(
          'Bookings can only be made up to 12 months in advance.',
        );
      }
  
      const normalizedTitle = dto.eventTitle.trim();
      const normalizedLocation = dto.location.trim();
  
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            // Release bookings whose request/payment deadline has passed.
            const expired = await tx.booking.findMany({
              where: {
                status: {
                  in: [
                    BookingStatus.PENDING,
                    BookingStatus.ACCEPTED,
                    BookingStatus.AWAITING_PAYMENT,
                  ],
                },
                expiresAt: { lte: now },
              },
              select: {
                id: true,
                status: true,
                customerId: true,
              },
            });
  
            if (expired.length) {
              await tx.booking.updateMany({
                where: {
                  id: { in: expired.map((booking) => booking.id) },
                  status: {
                    in: [
                      BookingStatus.PENDING,
                      BookingStatus.ACCEPTED,
                      BookingStatus.AWAITING_PAYMENT,
                    ],
                  },
                  expiresAt: { lte: now },
                },
                data: {
                  status: BookingStatus.EXPIRED,
                },
              });
  
              await tx.bookingStatusHistory.createMany({
                data: expired.map((booking) => ({
                  bookingId: booking.id,
                  changedById: booking.customerId,
                  fromStatus: booking.status,
                  toStatus: BookingStatus.EXPIRED,
                  reason: 'Booking request or payment deadline expired.',
                })),
              });
            }
  
            const service = await tx.photographyService.findFirst({
              where: {
                id: dto.serviceId,
                status: 'PUBLISHED',
                deletedAt: null,
                owner: {
                  role: Role.PHOTOGRAPHER,
                  status: 'ACTIVE',
                  deletedAt: null,
                },
              },
              select: {
                id: true,
                ownerId: true,
              },
            });
  
            if (!service) {
              throw new NotFoundException(
                'This photography service is not available.',
              );
            }
  
            if (service.ownerId === user.id) {
              throw new BadRequestException(
                'You cannot book your own photography service.',
              );
            }
  
            const servicePackage =
              await tx.photographyServicePackage.findFirst({
                where: {
                  id: dto.packageId,
                  serviceId: service.id,
                  isActive: true,
                },
                select: {
                  id: true,
                  priceKes: true,
                  depositKes: true,
                  durationMinutes: true,
                },
              });
  
            if (!servicePackage) {
              throw new NotFoundException(
                'The selected package is unavailable.',
              );
            }
  
            const endAt = new Date(
              startAt.getTime() +
                servicePackage.durationMinutes * 60 * 1000,
            );
  
            // Reject dates that overlap a photographer's blocked period.
            const blockedException =
              await tx.photographerAvailabilityException.findFirst({
                where: {
                  ownerId: service.ownerId,
                  isAvailable: false,
                  startAt: { lt: endAt },
                  endAt: { gt: startAt },
                },
                select: { id: true },
              });
  
            if (blockedException) {
              throw new ConflictException(
                'The photographer is unavailable during this period.',
              );
            }
  
            // Verify that the entire appointment fits within one weekly rule.
            // Date calculations use the service's configured Nairobi timezone.
            const weekday = new Intl.DateTimeFormat('en-US', {
              timeZone: 'Africa/Nairobi',
              weekday: 'short',
            }).format(startAt);
  
            const weekdayMap: Record<string, number> = {
              Sun: 0,
              Mon: 1,
              Tue: 2,
              Wed: 3,
              Thu: 4,
              Fri: 5,
              Sat: 6,
            };
  
            const startParts = new Intl.DateTimeFormat('en-GB', {
              timeZone: 'Africa/Nairobi',
              hour: '2-digit',
              minute: '2-digit',
              hourCycle: 'h23',
            }).formatToParts(startAt);
  
            const endParts = new Intl.DateTimeFormat('en-GB', {
              timeZone: 'Africa/Nairobi',
              hour: '2-digit',
              minute: '2-digit',
              hourCycle: 'h23',
            }).formatToParts(endAt);
  
            const getMinute = (parts: Intl.DateTimeFormatPart[]) => {
              const hour = Number(
                parts.find((part) => part.type === 'hour')?.value,
              );
              const minute = Number(
                parts.find((part) => part.type === 'minute')?.value,
              );
              return hour * 60 + minute;
            };
  
            const startMinute = getMinute(startParts);
            const endMinute = getMinute(endParts);
  
            // This first implementation requires appointments to finish
            // on the same Nairobi calendar day.
            if (endMinute <= startMinute) {
              throw new BadRequestException(
                'Appointments cannot cross midnight. Choose an earlier start time.',
              );
            }
  
            const rule = await tx.photographerAvailabilityRule.findFirst({
              where: {
                ownerId: service.ownerId,
                dayOfWeek: weekdayMap[weekday],
                isActive: true,
                startMinute: { lte: startMinute },
                endMinute: { gte: endMinute },
              },
              select: { id: true },
            });
  
            const specialAvailability =
              await tx.photographerAvailabilityException.findFirst({
                where: {
                  ownerId: service.ownerId,
                  isAvailable: true,
                  startAt: { lte: startAt },
                  endAt: { gte: endAt },
                },
                select: { id: true },
              });
  
            if (!rule && !specialAvailability) {
              throw new ConflictException(
                'The requested time is outside the photographer’s availability.',
              );
            }
  
            const depositKes =
              servicePackage.depositKes && servicePackage.depositKes > 0
                ? servicePackage.depositKes
                : servicePackage.priceKes;
  
            const booking = await tx.booking.create({
              data: {
                reference: this.createReference(),
                customerId: user.id,
                photographerId: service.ownerId,
                serviceId: service.id,
                packageId: servicePackage.id,
                status: BookingStatus.PENDING,
                eventTitle: normalizedTitle,
                eventDetails: dto.eventDetails?.trim() || null,
                location: normalizedLocation,
                startAt,
                endAt,
                timezone: 'Africa/Nairobi',
                totalAmountKes: servicePackage.priceKes,
                depositKes,
                amountPaidKes: 0,
                customerNotes: dto.customerNotes?.trim() || null,
                expiresAt: new Date(now.getTime() + 48 * 60 * 60 * 1000),
              },
            });
  
            await tx.bookingStatusHistory.create({
              data: {
                bookingId: booking.id,
                changedById: user.id,
                fromStatus: null,
                toStatus: BookingStatus.PENDING,
                reason: 'Booking request created.',
              },
            });
  
            return booking;
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            maxWait: 5000,
            timeout: 15000,
          },
        );
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          ['P2002', 'P2004', 'P2034'].includes(error.code)
        ) {
          throw new ConflictException(
            'The requested time is no longer available. Please choose another time.',
          );
        }
  
        // PostgreSQL exclusion violations may be surfaced differently by
        // Prisma depending on the driver/adapter. Do not expose database details.
        if (
          error instanceof Error &&
          (error.message.includes('Booking_no_overlapping_active_bookings') ||
            error.message.includes('23P01'))
        ) {
          throw new ConflictException(
            'The requested time has already been booked. Please choose another time.',
          );
        }
  
        throw error;
      }
    }
  
    async listMine(user: AuthUser, query: ListBookingsQueryDto) {
      const where: Prisma.BookingWhereInput =
        user.role === Role.CUSTOMER
          ? { customerId: user.id }
          : user.role === Role.PHOTOGRAPHER
            ? { photographerId: user.id }
            : user.role === Role.SUPER_ADMIN
              ? {}
              : (() => {
                  throw new ForbiddenException('You cannot access bookings.');
                })();
  
      const limit = query.limit ?? 20;
  
      const bookings = await this.prisma.booking.findMany({
        where,
        take: limit + 1,
        ...(query.cursor
          ? {
              cursor: { id: query.cursor },
              skip: 1,
            }
          : {}),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          service: {
            select: {
              id: true,
              title: true,
              category: true,
              location: true,
            },
          },
          package: {
            select: {
              id: true,
              name: true,
              durationMinutes: true,
            },
          },
          customer: {
            select: {
              id: true,
              handle: true,
              displayName: true,
            },
          },
          photographer: {
            select: {
              id: true,
              handle: true,
              displayName: true,
            },
          },
        },
      });
  
      const hasMore = bookings.length > limit;
      const items = hasMore ? bookings.slice(0, limit) : bookings;
  
      return {
        items,
        nextCursor: hasMore ? items[items.length - 1].id : null,
      };
    }
  
    async getOne(bookingId: string, user: AuthUser) {
      return this.getOwnedBooking(bookingId, user);
    }
  
    async accept(bookingId: string, user: AuthUser) {
      this.ensurePhotographer(user);
  
      const booking = await this.prisma.booking.findFirst({
        where: {
          id: bookingId,
          photographerId: user.id,
        },
        select: { id: true },
      });
  
      if (!booking) {
        throw new NotFoundException('Booking not found.');
      }
  
      return this.prisma.$transaction(async (tx) => {
        return this.transitionBooking(tx, {
          bookingId,
          changedById: user.id,
          fromStatuses: [BookingStatus.PENDING],
          toStatus: BookingStatus.ACCEPTED,
          reason: 'Photographer accepted the booking request.',
          extraData: {
            acceptedAt: new Date(),
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });
      });
    }
  
    async reject(bookingId: string, user: AuthUser, reason?: string) {
      this.ensurePhotographer(user);
  
      const booking = await this.prisma.booking.findFirst({
        where: {
          id: bookingId,
          photographerId: user.id,
        },
        select: { id: true },
      });
  
      if (!booking) {
        throw new NotFoundException('Booking not found.');
      }
  
      return this.prisma.$transaction(async (tx) =>
        this.transitionBooking(tx, {
          bookingId,
          changedById: user.id,
          fromStatuses: [BookingStatus.PENDING],
          toStatus: BookingStatus.REJECTED,
          reason: reason?.trim() || 'Photographer rejected the request.',
          extraData: {
            expiresAt: null,
          },
        }),
      );
    }
  
    async cancel(bookingId: string, user: AuthUser, reason?: string) {
      if (
        user.role !== Role.CUSTOMER &&
        user.role !== Role.PHOTOGRAPHER &&
        user.role !== Role.SUPER_ADMIN
      ) {
        throw new ForbiddenException('You cannot cancel this booking.');
      }
  
      const booking = await this.prisma.booking.findUnique({
        where: { id: bookingId },
        select: {
          id: true,
          customerId: true,
          photographerId: true,
        },
      });
  
      if (
        !booking ||
        (user.role === Role.CUSTOMER && booking.customerId !== user.id) ||
        (user.role === Role.PHOTOGRAPHER &&
          booking.photographerId !== user.id)
      ) {
        throw new NotFoundException('Booking not found.');
      }
  
      return this.prisma.$transaction(async (tx) =>
        this.transitionBooking(tx, {
          bookingId,
          changedById: user.id,
          fromStatuses: CUSTOMER_CANCELLABLE_STATUSES,
          toStatus: BookingStatus.CANCELLED,
          reason: reason?.trim() || 'Booking cancelled.',
          extraData: {
            cancelledAt: new Date(),
            expiresAt: null,
          },
        }),
      );
    }
  
    async start(bookingId: string, user: AuthUser) {
      this.ensurePhotographer(user);
  
      const booking = await this.prisma.booking.findFirst({
        where: {
          id: bookingId,
          photographerId: user.id,
        },
        select: {
          id: true,
          startAt: true,
        },
      });
  
      if (!booking) {
        throw new NotFoundException('Booking not found.');
      }
  
      const earliestStart = new Date(
        booking.startAt.getTime() - 30 * 60 * 1000,
      );
  
      if (new Date() < earliestStart) {
        throw new BadRequestException(
          'You can only start a booking up to 30 minutes before its scheduled time.',
        );
      }
  
      return this.prisma.$transaction(async (tx) =>
        this.transitionBooking(tx, {
          bookingId,
          changedById: user.id,
          fromStatuses: [BookingStatus.CONFIRMED],
          toStatus: BookingStatus.IN_PROGRESS,
          reason: 'Photographer started the session.',
        }),
      );
    }
  
    async complete(bookingId: string, user: AuthUser) {
      this.ensurePhotographer(user);
  
      const booking = await this.prisma.booking.findFirst({
        where: {
          id: bookingId,
          photographerId: user.id,
        },
        select: { id: true },
      });
  
      if (!booking) {
        throw new NotFoundException('Booking not found.');
      }
  
      return this.prisma.$transaction(async (tx) =>
        this.transitionBooking(tx, {
          bookingId,
          changedById: user.id,
          fromStatuses: [BookingStatus.IN_PROGRESS],
          toStatus: BookingStatus.COMPLETED,
          reason: 'Photography session completed.',
          extraData: {
            completedAt: new Date(),
            expiresAt: null,
          },
        }),
      );
    }
  }