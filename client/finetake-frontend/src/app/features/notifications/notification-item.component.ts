// src/app/features/notifications/notification-item.component.ts
import { NgFor, NgIf, NgClass } from '@angular/common';
import { Component, EventEmitter, Input, Output, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AvatarComponent, TimeAgoPipe } from '../../shared/ui';
import { AppNotification } from '../../core/models/notification.model';

@Component({
  selector: 'app-notification-item',
  standalone: true,
  imports: [NgIf, NgClass, AvatarComponent, TimeAgoPipe],
  template: `
    <button
      type="button"
      class="row"
      [class.unread]="!n.seen"
      (click)="onClick()"
    >
      <div class="avatars">
        @for (p of visibleActors(); track p.userId; let i = $index) {
          <ft-avatar
            [name]="p.name || 'Unknown'"
            [src]="p.profileImage"
            [size]="i === 0 ? 40 : 28"
            [ngClass]="'stack-' + i"
          />
        }
        @if (extraActors() > 0) {
          <span class="extra">+{{ extraActors() }}</span>
        }
      </div>

      <div class="body">
        <p class="message">{{ n.message }}</p>
        <span class="time">{{ n.createdAt | timeAgo }}</span>
      </div>

      <span class="dot" *ngIf="!n.seen" aria-hidden="true"></span>
    </button>
  `,
  styles: [
    `
      .row {
        display: flex;
        align-items: center;
        gap: 12px;
        width: 100%;
        text-align: left;
        padding: 12px 16px;
        border: 0;
        background: transparent;
        cursor: pointer;
        border-bottom: 1px solid #f1f5f9;
        transition: background 120ms ease;
      }
      .row:hover { background: #f8fafc; }
      .row.unread { background: #eff6ff; }
      .row.unread:hover { background: #e0efff; }

      .avatars {
        display: flex;
        align-items: center;
        position: relative;
        min-width: 56px;
      }
      .avatars ft-avatar + ft-avatar,
      .avatars .extra {
        margin-left: -10px;
        border: 2px solid #fff;
        border-radius: 9999px;
        background: #e5e7eb;
      }
      .extra {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        font-size: 11px;
        font-weight: 600;
        color: #374151;
      }

      .body { flex: 1; min-width: 0; }
      .message {
        margin: 0;
        font-size: 14px;
        color: #0f172a;
        line-height: 1.35;
        overflow: hidden;
        text-overflow: ellipsis;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
      }
      .time { font-size: 12px; color: #64748b; }

      .dot {
        width: 8px;
        height: 8px;
        border-radius: 9999px;
        background: #2563eb;
        flex-shrink: 0;
      }
    `,
  ],
})
export class NotificationItemComponent {
  @Input({ required: true }) n!: AppNotification;
  @Output() open = new EventEmitter<AppNotification>();

  private readonly router = inject(Router);

  readonly visibleActors = computed(() => this.n.actorProfiles.slice(0, 2));
  readonly extraActors = computed(() =>
    Math.max(0, this.n.actorProfiles.length - 2),
  );

  onClick(): void {
    this.open.emit(this.n);
    if (this.n.actionUrl) {
      void this.router.navigateByUrl(this.n.actionUrl);
    }
  }
}