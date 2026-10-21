// src/app/features/notifications/notification-list.component.ts
import { NgFor, NgIf } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { NotificationStore } from '../../core/services/notification.store';
import { NotificationItemComponent } from './notification-item.component';
import { EmptyComponent, InViewDirective } from '../../shared/ui';

@Component({
  selector: 'app-notification-list',
  standalone: true,
  imports: [ NotificationItemComponent, InViewDirective, EmptyComponent],
  template: `
    <header class="head">
      <h1>Notifications</h1>
      <button
        type="button"
        class="mark-all"
        [disabled]="!store.hasUnread()"
        (click)="store.markAllAsSeen()"
      >
        Mark all as read
      </button>
    </header>

    @if (store.loading()) {
      <div class="state">Loading…</div>
    }

    @if (store.error()) {
      <div class="state error">
        {{ store.error() }}
        <button type="button" (click)="store.load()">Retry</button>
      </div>
    }

    @if (store.isEmpty()) {
      <ft-empty
        title="You're all caught up"
        hint="Likes, comments, follows and other activity will show up here."
      />
    }

    @if (store.items().length > 0) {
      <ul class="list">
        @for (n of store.items(); track n.id) {
          <li>
            <app-notification-item [n]="n" (open)="onOpen($event.id)" />
          </li>
        }
      </ul>
    }

    <div (ftInView)="store.loadMore()" class="sentinel"></div>

    @if (store.loadingMore()) {
      <div class="state">Loading more…</div>
    }
  `,
  styles: [
    `
      :host { display: block; max-width: 640px; margin: 0 auto; }
      .head {
        display: flex; align-items: center; justify-content: space-between;
        padding: 16px; border-bottom: 1px solid #e2e8f0;
      }
      .head h1 { font-size: 20px; margin: 0; }
      .mark-all {
        background: transparent; border: 1px solid #cbd5e1; border-radius: 8px;
        padding: 6px 12px; cursor: pointer; font-size: 13px; color: #0f172a;
      }
      .mark-all:disabled { opacity: 0.5; cursor: default; }
      .list { list-style: none; margin: 0; padding: 0; }
      .state { padding: 24px; text-align: center; color: #64748b; }
      .state.error { color: #b91c1c; }
      .sentinel { height: 1px; }
    `,
  ],
})
export class NotificationListComponent implements OnInit {
  readonly store = inject(NotificationStore);

  ngOnInit(): void {
    void this.store.load();
  }

  onOpen(id: string): void {
    void this.store.markAsSeen(id);
  }
}