// src/app/shared/avatar.component.ts

import { Component, Input, computed, signal } from '@angular/core';
import { NgIf } from '@angular/common';

@Component({
  selector: 'app-avatar',
  standalone: true,
  imports: [NgIf],
  template: `
    <div
      class="avatar"
      [style.width.px]="size"
      [style.height.px]="size"
      [style.font-size.px]="size * 0.42"
      [attr.aria-label]="name"
    >
      <img
        *ngIf="showImage() && src()"
        [src]="src()!"
        [alt]="name"
        (error)="onError()"
        loading="lazy"
      />
      <span *ngIf="!showImage() || !src()" class="initials">{{ initials() }}</span>
    </div>
  `,
  styles: [
    `
      .avatar {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 9999px;
        overflow: hidden;
        background: #e5e7eb;
        color: #374151;
        font-weight: 600;
        flex-shrink: 0;
      }
      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .initials {
        line-height: 1;
        user-select: none;
      }
    `,
  ],
})
export class AvatarComponent {
  @Input({ required: true }) name!: string;
  @Input() size = 36;
  @Input() set imageUrl(value: string | null | undefined) {
    this.src.set(value ?? null);
    this.errored.set(false);
  }

  readonly src = signal<string | null>(null);
  private readonly errored = signal(false);

  readonly showImage = computed(() => !this.errored());

  readonly initials = computed(() => {
    const parts = this.name?.trim().split(/\s+/).filter(Boolean) ?? [];
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  });

  onError(): void {
    this.errored.set(true);
  }
}