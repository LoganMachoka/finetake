import { Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Creator, GalleryRow, Post } from '../../core/models';
import { Toast } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { AvatarComponent, EmptyComponent, InViewDirective, VerifiedComponent } from '../../shared/ui';
import { PostCardComponent } from '../feed/post-card.component';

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
  template: `
    <div class="mx-auto max-w-2xl">
      @if (c(); as c) {
        <header
          class="card flex flex-col items-center p-6 text-center sm:flex-row sm:items-start sm:gap-6 sm:text-left"
        >
          <ft-avatar [src]="c.avatarUrl" [name]="c.displayName" [size]="96" />
          <div class="mt-3 min-w-0 flex-1 sm:mt-0">
            <h1
              class="flex items-center justify-center gap-2 text-2xl font-bold sm:justify-start"
            >
              {{ c.displayName }}
              @if (c.verified) {
                <ft-verified />
              }
            </h1>
            <p class="text-sm text-mist">
              &#64;{{ c.handle }}
              @if (c.location) {
                <span class="ml-2 inline-flex items-center gap-1">
                  <ft-icon name="pin" [size]="13" /> {{ c.location }}
                </span>
              }
            </p>
            @if (c.bio) {
              <p class="mt-2 text-sm">{{ c.bio }}</p>
            }
            <p
              class="mt-3 flex justify-center gap-5 text-sm sm:justify-start"
            >
              <span><b>{{ c.postCount }}</b> posts</span>
              <span><b>{{ c.followerCount }}</b> followers</span>
              <span><b>{{ c.followingCount }}</b> following</span>
            </p>
            @if (!isMe()) {
              <button
                class="mt-4"
                [class]="c.isFollowing ? 'btn-ghost' : 'btn-gold'"
                [disabled]="followLoading()"
                (click)="follow(c)"
              >
                {{ c.isFollowing ? 'Following' : 'Follow' }}
              </button>
            } @else if (auth.isCreator()) {
              <a routerLink="/studio" class="btn-dark mt-4">Open studio</a>
            }
          </div>
        </header>

        <div class="my-4 flex gap-2" role="tablist">
          <button
            role="tab"
            [attr.aria-selected]="tab() === 'posts'"
            (click)="tab.set('posts')"
            class="rounded-full px-4 py-2 text-sm font-semibold"
            [class]="tab() === 'posts' ? 'bg-gold' : 'bg-white ring-1 ring-ink/10'"
          >
            Posts
          </button>
          <button
            role="tab"
            [attr.aria-selected]="tab() === 'galleries'"
            (click)="tab.set('galleries')"
            class="rounded-full px-4 py-2 text-sm font-semibold"
            [class]="tab() === 'galleries' ? 'bg-gold' : 'bg-white ring-1 ring-ink/10'"
          >
            Galleries
          </button>
        </div>

        @if (tab() === 'posts') {
          <div class="space-y-5">
            @for (p of posts(); track p.id) {
              <ft-post-card [post]="p" />
            }
            @if (loading()) {
              <div class="card"><ft-empty title="Loading…" /></div>
            } @else if (!posts().length) {
              <div class="card"><ft-empty title="No posts yet" /></div>
            }
            @if (cursor() && !loading()) {
              <div (ftInView)="loadMore()"></div>
            }
          </div>
        } @else {
          <div class="grid gap-4 sm:grid-cols-2">
            @for (g of galleries(); track g.id) {
              <a
                [routerLink]="['/gallery', g.id]"
                class="card p-5 transition hover:ring-gold"
              >
                <p class="font-display text-lg font-bold">{{ g.title }}</p>
                <p class="mt-1 text-sm text-mist">
                  {{ g._count.photos }} photos · KES {{ g.priceKes }} each
                </p>
                @if (g.location) {
                  <p class="text-xs text-mist">{{ g.location }}</p>
                }
              </a>
            } @empty {
              <div class="card sm:col-span-2">
                <ft-empty
                  title="No galleries yet"
                  hint="Published event galleries appear here."
                />
              </div>
            }
          </div>
        }
      } @else if (notFound()) {
        <div class="card">
          <ft-empty
            title="Creator not found"
            hint="Check the handle and try again."
          >
            <a routerLink="/discover" class="btn-gold mt-4">Discover creators</a>
          </ft-empty>
        </div>
      }
    </div>
  `,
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