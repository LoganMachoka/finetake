
import { Component, DestroyRef, inject, input, signal } from '@angular/core';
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

import { Creator, GalleryRow, Post } from '../../core/models/models';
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

@Component({
  selector: 'ft-creator',
  standalone: true,
  imports: [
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

  // State
  readonly c = signal<Creator | null>(null);
  readonly notFound = signal(false);
  readonly tab = signal<'posts' | 'galleries'>('posts');
  readonly posts = signal<Post[]>([]);
  readonly cursor = signal<string | null>(null);
  readonly loading = signal(false);
  readonly followLoading = signal(false);
  readonly galleries = signal<GalleryRow[]>([]);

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
}
