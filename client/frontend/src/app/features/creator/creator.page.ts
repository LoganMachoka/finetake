import { CommonModule } from '@angular/common';
import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import {
  EMPTY,
  Subject,
  catchError,
  exhaustMap,
  finalize,
  startWith,
  switchMap,
  tap,
} from 'rxjs';

import { Creator, GalleryRow, PhotographyService, Post } from '../../core/models/models';
import { Toast } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/icon.component';
import {
  AvatarComponent,
  EmptyComponent,
  InViewDirective,
  VerifiedComponent,
} from '../../shared/ui';
import { PostCardComponent } from '../feed/post-card.component';
import { Api } from '../../core/services/post.service';
import { AuthService } from '../../core/services/auth.service';
import { BookingService } from '../../core/services/booking.service';
import { NotificationStore } from '../../core/services/notification.store';
import { MOBILE_NAV, buildNav } from '../shell/shell.component';

@Component({
  selector: 'ft-creator',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    PostCardComponent,
    AvatarComponent,
    VerifiedComponent,
    EmptyComponent,
    InViewDirective,
    IconComponent,
  ],
  templateUrl: './creator.component.html',
})
export class CreatorPage {
  readonly handle = input.required<string>();

  readonly auth = inject(AuthService);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);
  private readonly destroyRef = inject(DestroyRef);
  private readonly bookingService = inject(BookingService);
  private readonly notifications = inject(NotificationStore);

  // State
  readonly c = signal<Creator | null>(null);
  readonly notFound = signal(false);
  readonly tab = signal<'posts' | 'galleries' | 'services'>('posts');
  readonly posts = signal<Post[]>([]);
  readonly cursor = signal<string | null>(null);
  readonly loading = signal(false);
  readonly followLoading = signal(false);
  readonly galleries = signal<GalleryRow[]>([]);

  readonly services = signal<PhotographyService[]>([]);
  readonly servicesLoading = signal(false);
  readonly servicesError = signal(false);

  /** Nav links that don't fit in the mobile bottom bar. */
  readonly moreLinks = computed(() => {
    const pinned = new Set(MOBILE_NAV.map((i) => i.path));
    return buildNav(this.auth.user()?.role).filter((i) => !pinned.has(i.path));
  });

  /** Emits when the viewport sentinel asks for the next page. */
  private readonly nextPage$ = new Subject<void>();

  constructor() {
    const handle$ = toObservable(this.handle);

    // Profile
    handle$
      .pipe(
        tap(() => {
          this.c.set(null);
          this.notFound.set(false);
          this.tab.set('posts');
          this.followLoading.set(false);
        }),
        switchMap((handle) =>
          this.api.creator(handle).pipe(
            catchError(() => {
              this.notFound.set(true);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((creator) => this.c.set(creator));

    // Galleries
    handle$
      .pipe(
        tap(() => this.galleries.set([])),
        switchMap((handle) =>
          this.api.creatorGalleries(handle).pipe(catchError(() => EMPTY)),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((page) => this.galleries.set(page.items));

    // Published photography services
    handle$
      .pipe(
        tap(() => {
          this.services.set([]);
          this.servicesLoading.set(true);
          this.servicesError.set(false);
        }),
        switchMap((handle) =>
          this.bookingService.getCreatorServices(handle).pipe(
            catchError(() => {
              this.servicesError.set(true);
              return EMPTY;
            }),
            finalize(() => this.servicesLoading.set(false)),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((services) => {
        this.services.set(services);
      });

    // Posts: first page and pagination
    handle$
      .pipe(
        tap(() => {
          this.posts.set([]);
          this.cursor.set(null);
          this.loading.set(false);
        }),
        switchMap((handle) =>
          this.nextPage$.pipe(
            startWith(undefined),
            exhaustMap(() => {
              this.loading.set(true);

              return this.api.feed('FOR_YOU', this.cursor(), handle).pipe(
                finalize(() => this.loading.set(false)),
                catchError(() => EMPTY),
              );
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((page) => {
        this.posts.update((list) => [...list, ...page.items]);
        this.cursor.set(page.nextCursor);
      });
  }

  isMe(): boolean {
    const me = this.auth.user()?.handle;
    return !!me && me === this.c()?.handle;
  }

  /**
   * Opens the messaging page for this creator.
   * Creator.id must be the creator's actual User ID.
   */
  message(creator: Creator): void {
    const returnUrl = `/messages?userId=${encodeURIComponent(creator.id)}`;

    if (!this.auth.isAuthed()) {
      this.router.navigate(['/login'], {
        queryParams: { returnUrl },
      });
      return;
    }

    this.router.navigate(['/messages'], {
      queryParams: { userId: creator.id },
    });
  }

  loadMore(): void {
    if (this.cursor() && !this.loading()) {
      this.nextPage$.next();
    }
  }

  follow(creator: Creator): void {
    if (!this.auth.isAuthed()) {
      this.router.navigate(['/login'], {
        queryParams: { returnUrl: this.router.url },
      });
      return;
    }

    if (this.followLoading()) return;

    const next = !creator.isFollowing;

    // Optimistic update
    this.c.set({
      ...creator,
      isFollowing: next,
      followerCount: creator.followerCount + (next ? 1 : -1),
    });

    this.followLoading.set(true);

    this.api
      .follow(creator.handle, next)
      .pipe(
        finalize(() => this.followLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        error: (e) => {
          // Roll back only if the same profile is still being viewed.
          if (this.c()?.handle === creator.handle) {
            this.c.set(creator);
          }

          this.toast.error(e);
        },
      });
  }

  async logout(): Promise<void> {
    await this.auth.logout();
    this.notifications.reset();
    this.router.navigate(['/']);
  }

  getStartingPrice(service: PhotographyService): number | null {
    const activePackages = (service.packages ?? []).filter(
      (pkg) => pkg.isActive,
    );

    if (!activePackages.length) return null;

    return Math.min(...activePackages.map((pkg) => pkg.priceKes));
  }

  getActivePackageCount(service: PhotographyService): number {
    return (service.packages ?? []).filter(
      (pkg) => pkg.isActive,
    ).length;
  }

  viewPhotographyService(service: PhotographyService): void {
    void this.router.navigate(['/services', service.id]);
  }
}