// creator.component.ts
import { Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';

import { Creator, GalleryRow, Post } from '../../core/models/models';
import { Toast } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { AvatarComponent, EmptyComponent, InViewDirective, VerifiedComponent } from '../../shared/ui';
import { PostCardComponent } from '../feed/post-card.component';
import { Api } from '../../core/services/api.service';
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

  /** Guard against concurrent pagination triggers. */
  private loadingMore = false;

  constructor() {
    effect(() => {
      const handle = this.handle();
      this.resetState();
      this.loadProfile(handle);
      this.loadGalleries(handle);
      this.loadPosts(handle, true);
    });
  }

  isMe(): boolean {
    return this.auth.user()?.handle === this.c()?.handle;
  }

  loadMore(): void {
    const handle = this.handle();
    if (!handle || this.loadingMore || !this.cursor()) return;
    this.loadPosts(handle, false);
  }

  follow(c: Creator): void {
    if (!this.auth.isAuthed()) {
      this.router.navigate(['/login'], {
        queryParams: { returnUrl: this.router.url },
      });
      return;
    }
    if (this.followLoading()) return;

    const next = !c.isFollowing;
    const previous = c;

    // Optimistic update
    this.c.set({
      ...c,
      isFollowing: next,
      followerCount: c.followerCount + (next ? 1 : -1),
    });
    this.followLoading.set(true);

    this.api
      .follow(c.handle, next)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.followLoading.set(false),
        error: (e) => {
          this.c.set(previous);
          this.followLoading.set(false);
          this.toast.error(e);
        },
      });
  }

  private resetState(): void {
    this.c.set(null);
    this.notFound.set(false);
    this.posts.set([]);
    this.cursor.set(null);
    this.tab.set('posts');
    this.galleries.set([]);
    this.loading.set(false);
    this.followLoading.set(false);
    this.loadingMore = false;
  }

  private loadProfile(handle: string): void {
    this.api
      .creator(handle)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (c) => this.c.set(c),
        error: () => this.notFound.set(true),
      });
  }

  private loadGalleries(handle: string): void {
    this.api
      .creatorGalleries(handle)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (g) => this.galleries.set(g.items),
        error: () => this.galleries.set([]),
      });
  }

  private loadPosts(handle: string, first: boolean): void {
    if (this.loadingMore) return;
    this.loadingMore = true;
    this.loading.set(true);

    const cursor = first ? null : this.cursor();

    this.api
      .feed('FOR_YOU', cursor, handle)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.posts.update((list) => [...list, ...page.items]);
          this.cursor.set(page.nextCursor);
          this.loading.set(false);
          this.loadingMore = false;
        },
        error: () => {
          this.loading.set(false);
          this.loadingMore = false;
        },
      });
  }
}