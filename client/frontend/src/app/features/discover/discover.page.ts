// discover.component.ts
import { Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';

import { Creator } from '../../core/models/models';
import { Toast } from '../../core/services/toast.service';
import {
  AvatarComponent,
  EmptyComponent,
  InViewDirective,
  VerifiedComponent,
} from '../../shared/ui';
import { Api } from '../../core/services/post.service';
import { AuthService } from '../../core/services/auth.service';

type Role = '' | 'PHOTOGRAPHER' | 'EDITOR' | 'STUDIO';

@Component({
  selector: 'ft-discover',
  standalone: true,
  imports: [RouterLink, AvatarComponent, VerifiedComponent, EmptyComponent, InViewDirective],
  templateUrl: './discover.component.html',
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