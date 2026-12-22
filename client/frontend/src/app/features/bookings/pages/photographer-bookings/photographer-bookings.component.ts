import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';

import {
  Booking,
  BookingStatus,
} from '../../../../core/models/models';
import { BookingService } from '../../../../core/services/booking.service';
import { Toast } from '../../../../core/services/toast.service';
import {
  EmptyComponent,
  AvatarComponent,
  VerifiedComponent,
} from '../../../../shared/ui';

type BookingFilter =
  | 'ALL'
  | 'PENDING'
  | 'AWAITING_PAYMENT'
  | 'CONFIRMED'
  | 'IN_PROGRESS'
  | 'COMPLETED';

/** Accepted by the photographer, waiting for the customer's deposit. */
const AWAITING_PAYMENT_STATUSES: readonly BookingStatus[] = [
  'ACCEPTED',
  'AWAITING_PAYMENT',
];

interface Creator {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  verified: boolean;
  followerCount: number;
  isFollowing: boolean;
}

@Component({
  selector: 'ft-photographer-bookings',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    EmptyComponent,
    AvatarComponent,
    VerifiedComponent,
  ],
  templateUrl: './photographer-bookings.component.html',
})
export class PhotographerBookingsComponent {
  private readonly api = inject(BookingService);
  private readonly toast = inject(Toast);
  private readonly destroyRef = inject(DestroyRef);

  readonly bookings = signal<Booking[]>([]);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly nextCursor = signal<string | null>(null);
  readonly processingId = signal<string | null>(null);
  readonly activeFilter = signal<BookingFilter>('ALL');

  // Right rail creators
  readonly creators = signal<Creator[]>([]);

  readonly filters: { label: string; value: BookingFilter }[] = [
    { label: 'All requests', value: 'ALL' },
    { label: 'Pending', value: 'PENDING' },
    { label: 'Awaiting payment', value: 'AWAITING_PAYMENT' },
    { label: 'Confirmed', value: 'CONFIRMED' },
    { label: 'In progress', value: 'IN_PROGRESS' },
    { label: 'Completed', value: 'COMPLETED' },
  ];

  /** Stat-card counts (loaded page only), computed once per bookings change. */
  readonly counts = computed(() => {
    const items = this.bookings();
    return {
      pending: items.filter((b) => b.status === 'PENDING').length,
      awaitingPayment: items.filter((b) =>
        AWAITING_PAYMENT_STATUSES.includes(b.status),
      ).length,
      confirmed: items.filter((b) => b.status === 'CONFIRMED').length,
      inProgress: items.filter((b) => b.status === 'IN_PROGRESS').length,
      completed: items.filter((b) => b.status === 'COMPLETED').length,
    };
  });

  /** Bookings after applying the active filter. */
  readonly filteredBookings = computed<Booking[]>(() => {
    const filter = this.activeFilter();
    const items = this.bookings();

    switch (filter) {
      case 'ALL':
        return items;
      case 'AWAITING_PAYMENT':
        return items.filter((b) => AWAITING_PAYMENT_STATUSES.includes(b.status));
      default:
        // PENDING, CONFIRMED, IN_PROGRESS, COMPLETED: exact status match
        return items.filter((b) => b.status === filter);
    }
  });

  constructor() {
    this.loadBookings(true);
  }

  loadBookings(firstPage: boolean): void {
    if (firstPage) {
      this.loading.set(true);
      this.nextCursor.set(null);
    } else {
      this.loadingMore.set(true);
    }

    this.api
      .getPhotographerBookings(
        20,
        firstPage ? undefined : this.nextCursor() ?? undefined,
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.bookings.update((current) =>
            firstPage ? page.items : [...current, ...page.items],
          );

          this.nextCursor.set(page.nextCursor ?? null);
          this.loading.set(false);
          this.loadingMore.set(false);
        },
        error: (error) => {
          this.loading.set(false);
          this.loadingMore.set(false);
          this.toast.error(error, 'Unable to load booking requests.');
        },
      });
  }

  setFilter(filter: BookingFilter): void {
    this.activeFilter.set(filter);
  }

  follow(creator: Creator): void {
    this.creators.update((list) =>
      list.map((c) =>
        c.id === creator.id ? { ...c, isFollowing: !c.isFollowing } : c,
      ),
    );
  }

  acceptBooking(booking: Booking): void {
    if (booking.status !== 'PENDING') return;

    if (
      !window.confirm(
        'Accept this request? The customer will then have 24 hours to pay the deposit.',
      )
    ) {
      return;
    }

    this.runAction(
      booking.id,
      () => this.api.acceptBooking(booking.id),
      'Request accepted. Waiting for the customer to pay the deposit.',
    );
  }

  rejectBooking(booking: Booking): void {
    if (booking.status !== 'PENDING') return;

    if (!window.confirm('Are you sure you want to reject this booking request?')) {
      return;
    }

    this.runAction(
      booking.id,
      () => this.api.rejectBooking(booking.id, 'Request declined by photographer'),
      'Booking request rejected.',
    );
  }

  startBooking(booking: Booking): void {
    if (booking.status !== 'CONFIRMED') return;

    if (!window.confirm('Start this photography session?')) return;

    this.runAction(
      booking.id,
      () => this.api.startBooking(booking.id),
      'Photography session started.',
    );
  }

  completeBooking(booking: Booking): void {
    if (booking.status !== 'IN_PROGRESS') return;

    if (!window.confirm('Mark this photography session as completed?')) {
      return;
    }

    this.runAction(
      booking.id,
      () => this.api.completeBooking(booking.id),
      'Booking marked as completed.',
    );
  }

  private runAction(
    bookingId: string,
    request: () => Observable<unknown>,
    successMessage: string,
  ): void {
    if (this.processingId()) return; // block concurrent actions

    this.processingId.set(bookingId);

    request()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.processingId.set(null);
          this.toast.show(successMessage, 'ok');
          this.loadBookings(true);
        },
        error: (error) => {
          this.processingId.set(null);
          this.toast.error(error, 'Unable to update this booking.');
        },
      });
  }

  statusLabel(status: BookingStatus): string {
    const labels: Record<BookingStatus, string> = {
      PENDING: 'New request',
      ACCEPTED: 'Awaiting payment',
      AWAITING_PAYMENT: 'Awaiting payment',
      CONFIRMED: 'Confirmed',
      IN_PROGRESS: 'In progress',
      COMPLETED: 'Completed',
      REJECTED: 'Rejected',
      CANCELLED: 'Cancelled',
      EXPIRED: 'Expired',
    };

    return labels[status] ?? status;
  }

  statusClass(status: BookingStatus): string {
    const classes: Record<BookingStatus, string> = {
      PENDING: 'bg-gold/10 text-gold-dark ring-gold/20',
      ACCEPTED: 'bg-ink/5 text-ink/70 ring-ink/10',
      AWAITING_PAYMENT: 'bg-ink/5 text-ink/70 ring-ink/10',
      CONFIRMED: 'bg-gold/10 text-gold-dark ring-gold/20',
      IN_PROGRESS: 'bg-ink/5 text-ink/70 ring-ink/10',
      COMPLETED: 'bg-gold/20 text-gold-dark ring-gold/30',
      REJECTED: 'bg-red-500/5 text-red-500 ring-red-500/20',
      CANCELLED: 'bg-ink/5 text-mist ring-ink/10',
      EXPIRED: 'bg-ink/5 text-mist ring-ink/10',
    };

    return classes[status] ?? 'bg-ink/5 text-mist ring-ink/10';
  }

  customerName(booking: Booking): string {
    return booking.customer?.displayName || booking.customer?.handle || 'Customer';
  }
}