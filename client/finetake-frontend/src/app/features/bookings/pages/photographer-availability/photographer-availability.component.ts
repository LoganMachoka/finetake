import { Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  AvailabilityRule,
  AvailabilityException,
} from '../../../../core/models/models';

import { BookingService } from '../../../../core/services/booking.service';
import { Toast } from '../../../../core/services/toast.service';
import {
  AvatarComponent,
  VerifiedComponent,
} from '../../../../shared/ui';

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
  selector: 'ft-photographer-availability',
  standalone: true,
  imports: [
    FormsModule,
    DatePipe,
    RouterLink,
    AvatarComponent,
    VerifiedComponent,
  ],
  templateUrl: './photographer-availability.component.html',
})
export class PhotographerAvailabilityComponent {
  private readonly api = inject(BookingService);
  private readonly toast = inject(Toast);
  private readonly destroyRef = inject(DestroyRef);

  readonly rules = signal<AvailabilityRule[]>([]);
  readonly exceptions = signal<AvailabilityException[]>([]);

  readonly loading = signal(true);
  readonly savingRule = signal(false);
  readonly savingException = signal(false);
  readonly deletingId = signal<string | null>(null);

  // Right rail creators
  readonly creators = signal<Creator[]>([]);

  readonly days = [
    { value: 0, label: 'Sunday' },
    { value: 1, label: 'Monday' },
    { value: 2, label: 'Tuesday' },
    { value: 3, label: 'Wednesday' },
    { value: 4, label: 'Thursday' },
    { value: 5, label: 'Friday' },
    { value: 6, label: 'Saturday' },
  ];

  ruleForm = {
    dayOfWeek: 1,
    startTime: '08:00',
    endTime: '17:00',
    isActive: true,
  };

  exceptionForm = {
    startAt: '',
    endAt: '',
    isAvailable: false,
    reason: '',
  };

  constructor() {
    this.loadAvailability();
  }

  loadAvailability(): void {
    this.loading.set(true);

    let rulesLoaded = false;
    let exceptionsLoaded = false;

    const finishLoading = () => {
      if (rulesLoaded && exceptionsLoaded) {
        this.loading.set(false);
      }
    };

    this.api
      .getAvailabilityRules()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rules) => {
          this.rules.set(rules);
          rulesLoaded = true;
          finishLoading();
        },
        error: (error) => {
          rulesLoaded = true;
          finishLoading();
          this.toast.error(error, 'Unable to load weekly availability.');
        },
      });

    this.api
      .getAvailabilityExceptions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (exceptions) => {
          this.exceptions.set(exceptions);
          exceptionsLoaded = true;
          finishLoading();
        },
        error: (error) => {
          exceptionsLoaded = true;
          finishLoading();
          this.toast.error(error, 'Unable to load availability exceptions.');
        },
      });
  }

  follow(creator: Creator): void {
    this.creators.update((list) =>
      list.map((c) =>
        c.id === creator.id ? { ...c, isFollowing: !c.isFollowing } : c,
      ),
    );
  }

  addRule(): void {
    if (this.savingRule()) return;

    const startMinute = this.toMinutes(this.ruleForm.startTime);
    const endMinute = this.toMinutes(this.ruleForm.endTime);

    if (startMinute === null || endMinute === null) {
      this.toast.error('Please provide valid working hours.');
      return;
    }

    if (endMinute <= startMinute) {
      this.toast.error('End time must be later than start time.');
      return;
    }

    this.savingRule.set(true);

    this.api
      .createAvailabilityRule({
        dayOfWeek: Number(this.ruleForm.dayOfWeek),
        startMinute,
        endMinute,
        isActive: this.ruleForm.isActive,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rule) => {
          this.rules.update((items) => [...items, rule]);
          this.savingRule.set(false);
          this.toast.show('Working hours added successfully.', 'ok');

          this.ruleForm = {
            ...this.ruleForm,
            startTime: '08:00',
            endTime: '17:00',
          };
        },
        error: (error) => {
          this.savingRule.set(false);
          this.toast.error(error, 'Unable to add working hours.');
        },
      });
  }

  deleteRule(rule: AvailabilityRule): void {
    if (this.deletingId()) return;
    if (!window.confirm('Delete this weekly working-hours rule?')) return;

    this.deletingId.set(rule.id);

    this.api
      .deleteAvailabilityRule(rule.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.rules.update((items) =>
            items.filter((item) => item.id !== rule.id),
          );

          this.deletingId.set(null);
          this.toast.show('Working-hours rule deleted.', 'ok');
        },
        error: (error) => {
          this.deletingId.set(null);
          this.toast.error(error, 'Unable to delete this rule.');
        },
      });
  }

  addException(): void {
    if (this.savingException()) return;

    if (!this.exceptionForm.startAt || !this.exceptionForm.endAt) {
      this.toast.error('Please select both start and end date/time.');
      return;
    }

    const startAt = this.toNairobiIso(this.exceptionForm.startAt);
    const endAt = this.toNairobiIso(this.exceptionForm.endAt);

    if (
      !startAt ||
      !endAt ||
      new Date(endAt).getTime() <= new Date(startAt).getTime()
    ) {
      this.toast.error('The end date/time must be later than the start.');
      return;
    }

    this.savingException.set(true);

    this.api
      .createAvailabilityException({
        startAt,
        endAt,
        isAvailable: this.exceptionForm.isAvailable,
        reason: this.exceptionForm.reason.trim() || undefined,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (exception) => {
          this.exceptions.update((items) => [...items, exception]);
          this.savingException.set(false);

          this.toast.show(
            this.exceptionForm.isAvailable
              ? 'Special availability added.'
              : 'Unavailable period added.',
            'ok',
          );

          this.exceptionForm = {
            startAt: '',
            endAt: '',
            isAvailable: false,
            reason: '',
          };
        },
        error: (error) => {
          this.savingException.set(false);
          this.toast.error(error, 'Unable to save this exception.');
        },
      });
  }

  deleteException(exception: AvailabilityException): void {
    if (this.deletingId()) return;
    if (!window.confirm('Delete this availability exception?')) return;

    this.deletingId.set(exception.id);

    this.api
      .deleteAvailabilityException(exception.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.exceptions.update((items) =>
            items.filter((item) => item.id !== exception.id),
          );

          this.deletingId.set(null);
          this.toast.show('Availability exception deleted.', 'ok');
        },
        error: (error) => {
          this.deletingId.set(null);
          this.toast.error(error, 'Unable to delete this exception.');
        },
      });
  }

  dayName(dayOfWeek: number): string {
    return this.days.find((day) => day.value === dayOfWeek)?.label ?? 'Unknown';
  }

  formatMinutes(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;

    const date = new Date();
    date.setHours(hours, remainingMinutes, 0, 0);

    return date.toLocaleTimeString('en-KE', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  }

  private toMinutes(value: string): number | null {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);

    if (!match) return null;

    return Number(match[1]) * 60 + Number(match[2]);
  }

  /** datetime-local values ("YYYY-MM-DDTHH:mm") are treated as East Africa Time (UTC+3, no DST). */
  private toNairobiIso(value: string): string | null {
    if (!value) return null;

    const withSeconds = value.length === 16 ? `${value}:00` : value;
    return `${withSeconds}+03:00`;
  }
}