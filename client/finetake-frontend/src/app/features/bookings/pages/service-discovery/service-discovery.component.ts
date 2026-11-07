import {
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { PhotographyService } from '../../../../core/models/models';
import { BookingService } from '../../../../core/services/booking.service';
import { Toast } from '../../../../core/services/toast.service';
import { EmptyComponent, AvatarComponent, VerifiedComponent } from '../../../../shared/ui';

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
  selector: 'ft-service-discovery',
  standalone: true,
  imports: [FormsModule, RouterLink, DecimalPipe, EmptyComponent, AvatarComponent, VerifiedComponent],
  templateUrl: './service-discovery.component.html',
})
export class ServiceDiscoveryComponent {
  private readonly api = inject(BookingService);
  private readonly toast = inject(Toast);
  private readonly destroyRef = inject(DestroyRef);

  readonly services = signal<PhotographyService[]>([]);
  readonly loading = signal(false);
  readonly loadingMore = signal(false);
  readonly nextCursor = signal<string | null>(null);

  // Right rail creators
  readonly creators = signal<Creator[]>([]);

  category = '';
  location = '';

  readonly categories = [
    'WEDDING',
    'PORTRAIT',
    'EVENT',
    'PRODUCT',
    'FASHION',
    'CORPORATE',
    'OTHER',
  ];

  constructor() {
    this.loadServices(true);
  }

  search(): void {
    this.loadServices(true);
  }

  clearFilters(): void {
    this.category = '';
    this.location = '';
    this.loadServices(true);
  }

  loadMore(): void {
    if (!this.nextCursor() || this.loadingMore()) return;
    this.loadServices(false);
  }

  follow(creator: Creator): void {
    this.creators.update((list) =>
      list.map((c) =>
        c.id === creator.id ? { ...c, isFollowing: !c.isFollowing } : c,
      ),
    );
  }

  private loadServices(firstPage: boolean): void {
    if (firstPage) {
      this.loading.set(true);
      this.nextCursor.set(null);
    } else {
      this.loadingMore.set(true);
    }

    this.api
      .getServices({
        category: this.category || undefined,
        location: this.location.trim() || undefined,
        cursor: firstPage ? undefined : this.nextCursor() || undefined,
        limit: 12,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.services.update((current) =>
            firstPage ? page.items : [...current, ...page.items],
          );

          this.nextCursor.set(page.nextCursor ?? null);
          this.loading.set(false);
          this.loadingMore.set(false);
        },
        error: (error) => {
          this.loading.set(false);
          this.loadingMore.set(false);
          this.toast.error(error);
        },
      });
  }

  startingPrice(service: PhotographyService): number | null {
    const prices = (service.packages ?? [])
      .filter((item) => item.isActive)
      .map((item) => item.priceKes);

    return prices.length ? Math.min(...prices) : null;
  }

  photographerName(service: PhotographyService): string {
    return service.owner?.displayName || service.owner?.handle || 'Photographer';
  }

  trackById(_: number, item: PhotographyService): string {
    return item.id;
  }
}