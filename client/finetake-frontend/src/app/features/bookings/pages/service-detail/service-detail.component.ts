// service-detail.component.ts
import {
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  PhotographyService,
  PhotographyServicePackage,
  PhotographerAvailability,
} from '../../../../core/models/models';
import { BookingService } from '../../../../core/services/booking.service';
import { AuthService } from '../../../../core/services/auth.service';
import { Toast } from '../../../../core/services/toast.service';

@Component({
  selector: 'ft-service-detail',
  standalone: true,
  imports: [FormsModule, RouterLink, DatePipe, DecimalPipe, CommonModule],
  templateUrl: './service-detail.component.html',
})
export class ServiceDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(BookingService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(Toast);
  private readonly destroyRef = inject(DestroyRef);

  // ── Service state ──────────────────────────────────────────────
  readonly service = signal<PhotographyService | null>(null);
  readonly selectedPackage = signal<PhotographyServicePackage | null>(null);
  readonly loading = signal(true);

  // ── Availability state ────────────────────────────────────────
  readonly availabilityLoading = signal(false);
  readonly availabilityChecked = signal(false);
  readonly availability = signal<PhotographerAvailability | null>(null);

  // ── Booking state ─────────────────────────────────────────────
  readonly bookingLoading = signal(false);

  // ── Derived ───────────────────────────────────────────────────
  readonly today = this.getNairobiDate();

  readonly activePackages = computed(
    () => this.service()?.packages?.filter((p) => p.isActive) ?? [],
  );

  readonly canSubmit = computed(
    () =>
      !!this.selectedPackage() &&
      !!this.bookingDate &&
      !!this.bookingTime &&
      !!this.eventTitle.trim() &&
      !!this.location.trim() &&
      this.availabilityChecked() &&
      !this.bookingLoading(),
  );

  // ── Form fields (ngModel) ─────────────────────────────────────
  eventTitle = '';
  location = '';
  bookingDate = '';
  bookingTime = '';
  customerNotes = '';

  constructor() {
    const id = this.route.snapshot.paramMap.get('id');

    if (!id) {
      this.router.navigate(['/services']);
      return;
    }

    this.api
      .getService(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (service) => {
          this.service.set(service);
          const firstPackage = service.packages?.find((item) => item.isActive);
          this.selectedPackage.set(firstPackage ?? null);
          this.loading.set(false);
        },
        error: (error) => {
          this.loading.set(false);
          this.toast.error(error);
          this.router.navigate(['/services']);
        },
      });
  }

  // ── Package selection ─────────────────────────────────────────
  selectPackage(item: PhotographyServicePackage): void {
    if (this.selectedPackage()?.id === item.id) {
      return;
    }
    this.selectedPackage.set(item);
    this.availabilityChecked.set(false);
    this.availability.set(null);
  }

  // ── Schedule change (date / time) ─────────────────────────────
  onScheduleChange(): void {
    this.availabilityChecked.set(false);
    this.availability.set(null);
  }

  // ── Availability check ────────────────────────────────────────
  checkAvailability(): void {
    const service = this.service();

    if (!service) {
      return;
    }

    if (!this.bookingDate) {
      this.toast.error('Please select a booking date.');
      return;
    }

    this.availabilityLoading.set(true);
    this.availabilityChecked.set(false);

    const from = `${this.bookingDate}T00:00:00+03:00`;
    const to = `${this.bookingDate}T23:59:59+03:00`;

    this.api
      .getAvailability(service.id, from, to)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (availability) => {
          this.availabilityLoading.set(false);
          this.availability.set(availability);
          this.availabilityChecked.set(true);
          this.toast.show(
            'Availability schedule loaded. Choose a time to request your booking.',
          );
        },
        error: (error) => {
          this.availabilityLoading.set(false);
          this.availability.set(null);
          this.toast.error(error);
        },
      });
  }

  // ── Submit booking ────────────────────────────────────────────
  submitBooking(): void {
    const service = this.service();
    const selectedPackage = this.selectedPackage();

    if (!this.auth.isAuthed()) {
      this.router.navigate(['/login'], {
        queryParams: { returnUrl: this.router.url },
      });
      return;
    }

    if (!service || !selectedPackage) {
      this.toast.error('Please select a service package.');
      return;
    }

    if (!this.eventTitle.trim()) {
      this.toast.error('Please provide an event title.');
      return;
    }

    if (!this.location.trim()) {
      this.toast.error('Please provide a location.');
      return;
    }

    if (!this.bookingDate || !this.bookingTime) {
      this.toast.error('Please select your preferred date and time.');
      return;
    }

    if (!this.availabilityChecked()) {
      this.toast.error('Please check availability for your selected date first.');
      return;
    }

    const startAt = `${this.bookingDate}T${this.bookingTime}:00+03:00`;

    if (new Date(startAt).getTime() <= Date.now()) {
      this.toast.error('Please choose a future date and time.');
      return;
    }

    this.bookingLoading.set(true);

    this.api
      .createBooking({
        serviceId: service.id,
        packageId: selectedPackage.id,
        startAt,
        eventTitle: this.eventTitle.trim(),
        location: this.location.trim(),
        customerNotes: this.customerNotes.trim() || undefined,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.bookingLoading.set(false);
          this.toast.show('Booking request submitted successfully.');
          this.router.navigate(['/bookings']);
        },
        error: (error) => {
          this.bookingLoading.set(false);
          this.toast.error(error);
        },
      });
  }

  // ── Helpers ───────────────────────────────────────────────────
  photographerName(): string {
    const owner = this.service()?.owner;
    return owner?.displayName || owner?.handle || 'Photographer';
  }

  private getNairobiDate(): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }
}