import { Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Creator } from '../../core/models';
import { Toast } from '../../core/toast.service';
import {
  AvatarComponent,
  EmptyComponent,
  InViewDirective,
  VerifiedComponent,
} from '../../shared/ui';

type Role = '' | 'PHOTOGRAPHER' | 'EDITOR' | 'STUDIO';

@Component({
  selector: 'ft-discover',
  standalone: true,
  imports: [RouterLink, AvatarComponent, VerifiedComponent, EmptyComponent, InViewDirective],
  template: `
    <div class="mx-auto max-w-5xl">
      <h1 class="text-2xl font-bold">Discover creators</h1>
      @if (q()) {
        <p class="mt-1 text-sm text-mist">Results for "{{ q() }}"</p>
      }

      <div class="my-4 flex gap-2 overflow-x-auto" role="tablist" aria-label="Creator type">
        @for (r of roles; track r.id) {
          <button
            role="tab"
            [attr.aria-selected]="role() === r.id"
            (click)="setRole(r.id)"
            class="shrink-0 rounded-full px-4 py-2 text-sm font-semibold"
            [class]="
              role() === r.id
                ? 'bg-gold text-ink'
                : 'bg-white ring-1 ring-ink/10 hover:bg-ink/5'
            "
          >
            {{ r.label }}
          </button>
        }
      </div>

      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        @for (c of items(); track c.id) {
          <article class="card flex flex-col items-center p-5 text-center">
            <ft-avatar [src]="c.avatarUrl" [name]="c.displayName" [size]="72" />
            <a
              [routerLink]="['/creator', c.handle]"
              class="mt-3 flex items-center gap-1.5 font-display text-lg font-bold hover:underline"
            >
              {{ c.displayName }}
              @if (c.verified) {
                <ft-verified />
              }
            </a>
            <p class="text-xs text-mist">&#64;{{ c.handle }} · {{ roleLabel(c.role) }}</p>
            @if (c.bio) {
              <p class="mt-2 line-clamp-2 text-sm text-ink/70">{{ c.bio }}</p>
            }
            <p class="mt-2 text-xs text-mist">
              {{ c.followerCount }} followers · {{ c.postCount }} posts
            </p>
            <button
              class="mt-4 w-full"
              [class]="c.isFollowing ? 'btn-ghost' : 'btn-dark'"
              [disabled]="isFollowLoading(c.handle)"
              (click)="follow(c)"
            >
              {{ c.isFollowing ? 'Following' : 'Follow' }}
            </button>
          </article>
        }
      </div>

      @if (loading() && !items().length) {
        <div class="card mt-4"><ft-empty title="Loading…" /></div>
      } @else if (!loading() && !items().length) {
        <div class="card mt-4">
          <ft-empty title="No creators found" hint="Try a different name or category." />
        </div>
      }

      @if (cursor() && !loading()) {
        <div (ftInView)="loadMore()"></div>
      }
    </div>
  `,
})
export class DiscoverPage {
  readonly q = input<string>();

  private readonly api = inject(Api);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);
  private readonly destroyRef = inject(DestroyRef);

  readonly roles: ReadonlyArray<{ id: Role; label: string }> = [
    { id: '', label: 'All' },
    { id: 'PHOTOGRAPHER', label: 'Photographers' },
    { id: 'EDITOR', label: 'Editors' },
    { id: 'STUDIO', label: 'Studios' },
  ];

  readonly role = signal<Role>('');
  readonly items = signal<Creator[]>([]);
  readonly cursor = signal<string | null>(null);
  readonly loading = signal(false);

  /** Handles being followed right now (per-handle disable state). */
  readonly followLoading = signal<ReadonlySet<string>>(new Set());

  /**
   * Monotonic generation counter. Every reload / role change bumps this.
   * Any in-flight response tagged with an older generation is discarded.
   */
  private generation = 0;

  /** Guards against duplicate pagination calls before state settles. */
  private loadingMore = false;

  constructor() {
    // React to query changes only. Role changes are handled explicitly via setRole()
    // to avoid double-fetching when the effect re-runs.
    effect(() => {
      this.q();
      this.reload();
    });
  }

  roleLabel(r: string): string {
    return r === 'PHOTOGRAPHER'
      ? 'Photographer'
      : r === 'EDITOR'
        ? 'Editor'
        : r === 'STUDIO'
          ? 'Studio'
          : '';
  }

  isFollowLoading(handle: string): boolean {
    return this.followLoading().has(handle);
  }

  setRole(role: Role): void {
    if (this.role() === role) return;
    this.role.set(role);
    this.reload();
  }

  loadMore(): void {
    if (this.loadingMore || !this.cursor()) return;
    this.load(false);
  }

  follow(c: Creator): void {
    if (!this.auth.isAuthed()) {
      this.router.navigate(['/login'], { queryParams: { returnUrl: '/discover' } });
      return;
    }
    if (this.isFollowLoading(c.handle)) return;

    const on = !c.isFollowing;
    this.markFollowLoading(c.handle, true);

    // Optimistic update via immutable signal update.
    this.patchCreator(c.handle, (creator) => ({
      ...creator,
      isFollowing: on,
      followerCount: creator.followerCount + (on ? 1 : -1),
    }));

    this.api
      .follow(c.handle, on)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.markFollowLoading(c.handle, false),
        error: (e) => {
          // Roll back using the original values captured at click time.
          this.patchCreator(c.handle, (creator) => ({
            ...creator,
            isFollowing: c.isFollowing,
            followerCount: c.followerCount,
          }));
          this.markFollowLoading(c.handle, false);
          this.toast.error(e);
        },
      });
  }

  private reload(): void {
    this.generation++;
    this.loadingMore = false;
    this.items.set([]);
    this.cursor.set(null);
    this.loading.set(false);
    this.load(true);
  }

  private load(first: boolean): void {
    if (this.loadingMore) return;
    this.loadingMore = true;
    this.loading.set(true);

    const generation = this.generation;
    const cursor = first ? null : this.cursor();
    const q = this.q();
    const role = this.role() || undefined;

    this.api
      .creators(q, role, cursor)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          // Stale response from a superseded query — discard.
          if (generation !== this.generation) return;
          this.items.update((list) => [...list, ...page.items]);
          this.cursor.set(page.nextCursor);
          this.loading.set(false);
          this.loadingMore = false;
        },
        error: (e) => {
          if (generation !== this.generation) return;
          this.loading.set(false);
          this.loadingMore = false;
          this.toast.error(e);
        },
      });
  }

  /** Immutably replace a single creator in the list. */
  private patchCreator(handle: string, patch: (c: Creator) => Creator): void {
    this.items.update((list) =>
      list.map((c) => (c.handle === handle ? patch(c) : c)),
    );
  }

  private markFollowLoading(handle: string, loading: boolean): void {
    this.followLoading.update((set) => {
      const next = new Set(set);
      loading ? next.add(handle) : next.delete(handle);
      return next;
    });
  }
}