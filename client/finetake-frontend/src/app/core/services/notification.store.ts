// src/app/core/services/notification.store.ts

import { Injectable, computed, inject, signal } from '@angular/core';
import { NotificationService } from './notification.service';
import { AppNotification } from '../models/notification.model';

const PAGE_SIZE = 20;

@Injectable({ providedIn: 'root' })
export class NotificationStore {
  private readonly api = inject(NotificationService);

  readonly items = signal<AppNotification[]>([]);
  readonly unreadCount = signal(0);
  readonly cursor = signal<string | null>(null);
  readonly hasMore = signal(true);

  readonly loading = signal(false);
  readonly loadingMore = signal(false);
  readonly error = signal<string | null>(null);
  readonly initialized = signal(false);

  readonly isEmpty = computed(
    () => this.initialized() && this.items().length === 0,
  );
  readonly hasUnread = computed(() => this.unreadCount() > 0);

  /** Load first page (or reload). */
  async load(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const page = await this.api.getPage(null);
      this.items.set(page.notifications);
      this.unreadCount.set(page.unreadCount);
      this.cursor.set(lastId(page.notifications));
      this.hasMore.set(page.notifications.length >= PAGE_SIZE);
      this.initialized.set(true);
    } catch (e: unknown) {
      this.error.set('Failed to load notifications.');
    } finally {
      this.loading.set(false);
    }
  }

  /** Append next page. No-op if already loading or no more. */
  async loadMore(): Promise<void> {
    if (this.loadingMore() || !this.hasMore()) return;
    this.loadingMore.set(true);
    try {
      const page = await this.api.getPage(this.cursor());
      this.items.update((prev) => [...prev, ...page.notifications]);
      this.unreadCount.set(page.unreadCount);
      this.cursor.set(lastId(page.notifications) ?? this.cursor());
      this.hasMore.set(page.notifications.length >= PAGE_SIZE);
    } catch {
      this.hasMore.set(false);
    } finally {
      this.loadingMore.set(false);
    }
  }

  /** Refresh only the badge count (used on window focus, nav mount). */
  async refreshUnreadCount(): Promise<void> {
    try {
      const count = await this.api.getUnreadCount();
      this.unreadCount.set(count);
    } catch {
      /* silent */
    }
  }

  /** Optimistically mark one as seen. */
  async markAsSeen(id: string): Promise<void> {
    const target = this.items().find((n) => n.id === id);
    if (!target || target.seen) return;

    this.items.update((list) =>
      list.map((n) => (n.id === id ? { ...n, seen: true } : n)),
    );
    this.unreadCount.update((c) => Math.max(0, c - 1));

    try {
      await this.api.markAsSeen(id);
    } catch {
      // rollback
      this.items.update((list) =>
        list.map((n) => (n.id === id ? { ...n, seen: false } : n)),
      );
      this.unreadCount.update((c) => c + 1);
    }
  }

  /** Optimistically mark every visible item as seen. */
  async markAllAsSeen(): Promise<void> {
    const anyUnread = this.items().some((n) => !n.seen);
    if (!anyUnread && this.unreadCount() === 0) return;

    const snapshot = this.items();
    const prevCount = this.unreadCount();

    this.items.update((list) => list.map((n) => ({ ...n, seen: true })));
    this.unreadCount.set(0);

    try {
      await this.api.markAllAsSeen();
    } catch {
      this.items.set(snapshot);
      this.unreadCount.set(prevCount);
    }
  }

  /** Reset state — call on logout. */
  reset(): void {
    this.items.set([]);
    this.unreadCount.set(0);
    this.cursor.set(null);
    this.hasMore.set(true);
    this.loading.set(false);
    this.loadingMore.set(false);
    this.error.set(null);
    this.initialized.set(false);
  }
}

function lastId(list: AppNotification[]): string | null {
  return list.length > 0 ? list[list.length - 1].id : null;
}