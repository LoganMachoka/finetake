import { Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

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

type BookingFilter = 'ALL' | 'UPCOMING' | 'PENDING' | 'COMPLETED' | 'CANCELLED';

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
  selector: 'ft-my-bookings',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    EmptyComponent,
    AvatarComponent,
    VerifiedComponent,
  ],
  templateUrl: './my-bookings.component.html',
})
export class MyBookingsComponent {
  private readonly api = inject(BookingService);
  private readonly toast = inject(Toast);
  private readonly destroyRef = inject(DestroyRef);

  readonly bookings = signal<Booking[]>([]);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly nextCursor = signal<string | null>(null);
  readonly cancellingId = signal<string | null>(null);
  readonly activeFilter = signal<BookingFilter>('ALL');

  // Right rail creators
  readonly creators = signal<Creator[]>([]);

  readonly filters: { label: string; value: BookingFilter }[] = [
    { label: 'All bookings', value: 'ALL' },
    { label: 'Upcoming', value: 'UPCOMING' },
    { label: 'Pending', value: 'PENDING' },
    { label: 'Completed', value: 'COMPLETED' },
    { label: 'Cancelled', value: 'CANCELLED' },
  ];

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
      .getMyBookings(20, firstPage ? undefined : this.nextCursor() ?? undefined)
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
          this.toast.error(error, 'Unable to load your bookings.');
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

  filteredBookings(): Booking[] {
    const filter = this.activeFilter();
    const items = this.bookings();

    switch (filter) {
      case 'UPCOMING':
        return items.filter((booking) =>
          ['CONFIRMED', 'ACCEPTED', 'IN_PROGRESS'].includes(booking.status),
        );

      case 'PENDING':
        return items.filter((booking) => booking.status === 'PENDING');

      case 'COMPLETED':
        return items.filter((booking) => booking.status === 'COMPLETED');

      case 'CANCELLED':
        return items.filter((booking) =>
          ['CANCELLED', 'REJECTED', 'EXPIRED'].includes(booking.status),
        );

      default:
        return items;
    }
  }

  cancelBooking(booking: Booking): void {
    if (!['PENDING', 'ACCEPTED', 'CONFIRMED'].includes(booking.status)) {
      return;
    }

    const confirmed = window.confirm(
      'Are you sure you want to cancel this booking request?',
    );

    if (!confirmed) return;

    this.cancellingId.set(booking.id);

    this.api
      .cancelBooking(booking.id, 'Cancelled by customer')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.cancellingId.set(null);
          this.toast.show('Booking cancelled successfully.', 'ok');
          this.loadBookings(true);
        },
        error: (error) => {
          this.cancellingId.set(null);
          this.toast.error(error, 'Unable to cancel this booking.');
        },
      });
  }

  statusLabel(status: BookingStatus): string {
    const labels: Record<BookingStatus, string> = {
      PENDING: 'Awaiting response',
      ACCEPTED: 'Accepted',
      AWAITING_PAYMENT: 'Awaiting payment',
      CONFIRMED: 'Confirmed',
      IN_PROGRESS: 'In progress',
      COMPLETED: 'Completed',
      REJECTED: 'Declined',
      CANCELLED: 'Cancelled',
      EXPIRED: 'Expired',
    };

    return labels[status] ?? status;
  }

  statusClass(status: BookingStatus): string {
    const classes: Record<BookingStatus, string> = {
      PENDING: 'bg-gold/10 text-gold-dark ring-gold/20',
      ACCEPTED: 'bg-ink/5 text-ink/70 ring-ink/10',
      AWAITING_PAYMENT: 'bg-gold/10 text-gold-dark ring-gold/20',
      CONFIRMED: 'bg-gold/10 text-gold-dark ring-gold/20',
      IN_PROGRESS: 'bg-ink/5 text-ink/70 ring-ink/10',
      COMPLETED: 'bg-gold/20 text-gold-dark ring-gold/30',
      REJECTED: 'bg-red-500/5 text-red-500 ring-red-500/20',
      CANCELLED: 'bg-ink/5 text-mist ring-ink/10',
      EXPIRED: 'bg-ink/5 text-mist ring-ink/10',
    };

    return classes[status] ?? 'bg-ink/5 text-mist ring-ink/10';
  }

  photographerName(booking: Booking): string {
    return (
      booking.photographer?.displayName ||
      booking.photographer?.handle ||
      'Photographer'
    );
  }

  serviceTitle(booking: Booking): string {
    return booking.service?.title || 'Photography service';
  }

  trackById(_: number, booking: Booking): string {
    return booking.id;
  }
}