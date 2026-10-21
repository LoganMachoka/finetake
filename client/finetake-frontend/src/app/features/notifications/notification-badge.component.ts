// src/app/features/notifications/notification-badge.component.ts
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NotificationStore } from '../../core/services/notification.store';

@Component({
  selector: 'app-notification-badge',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <a
      routerLink="/notifications"
      routerLinkActive="is-active"
      class="bell relative grid h-10 w-10 place-items-center rounded-full transition-colors hover:bg-black/5"
      aria-label="Notifications"
    >
      <span class="material-icons text-[22px] leading-none text-ink" aria-hidden="true">
        notifications
      </span>
      @if (store.hasUnread()) {
        <span class="count">
          {{ store.unreadCount() > 99 ? '99+' : store.unreadCount() }}
        </span>
      }
    </a>
  `,
  styles: [`
    .count {
      position: absolute;
      top: 2px;
      right: 2px;
      min-width: 16px;
      height: 16px;
      padding: 0 4px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: #ef4444;
      color: #fff;
      font-size: 10px;
      font-weight: 700;
      line-height: 1;
      border-radius: 9999px;
      border: 2px solid #fff; /* White border so it pops off the icon */
      box-sizing: content-box;
    }
  `]
})
export class NotificationBadgeComponent implements OnInit, OnDestroy {
  readonly store = inject(NotificationStore);
  private readonly onFocus = () => void this.store.refreshUnreadCount();

  ngOnInit(): void {
    void this.store.refreshUnreadCount();
    window.addEventListener('focus', this.onFocus);
  }

  ngOnDestroy(): void {
    window.removeEventListener('focus', this.onFocus);
  }
}