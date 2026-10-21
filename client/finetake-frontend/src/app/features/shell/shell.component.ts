// shell.component.ts
import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { Toast } from '../../core/services/toast.service';
import { AvatarComponent } from '../../shared/ui';
import { AuthService } from '../../core/services/auth.service';
import { NotificationBadgeComponent } from '../notifications/notification-badge.component';
import { NotificationStore } from '../../core/services/notification.store';

@Component({
  selector: 'ft-shell',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    AvatarComponent,
    NotificationBadgeComponent,
  ],
  templateUrl: './shell.component.html',
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  readonly toast = inject(Toast);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationStore);

  nav() {
    const base = [
      { path: '/', label: 'Home', icon: 'home' },
      { path: '/discover', label: 'Discover', icon: 'explore' },
      { path: '/notifications', label: 'Notifications', icon: 'notifications' },
      { path: '/my-photos', label: 'My photos', icon: 'image' },
      { path: '/saved', label: 'Saved', icon: 'bookmark' },
      { path: '/stories', label: 'Stories', icon: 'auto_stories' },
    ];
    return this.auth.isCreator()
      ? [...base, { path: '/studio', label: 'Studio', icon: 'camera' }]
      : base;
  }

  mobileNav() {
    return [
      { path: '/', label: 'Home', icon: 'home' },
      { path: '/discover', label: 'Discover', icon: 'explore' },
      { path: '/create', label: 'Create', icon: 'add' },
      { path: '/my-photos', label: 'Photos', icon: 'image' },
      this.auth.isAuthed()
        ? { path: '/creator/' + this.auth.user()!.handle, label: 'Profile', icon: 'person' }
        : { path: '/login', label: 'Log in', icon: 'person' },
    ];
  }

  search(q: string) {
    this.router.navigate(['/discover'], { queryParams: { q: q.trim() || null } });
  }

  async logout() {
    await this.auth.logout();
    this.notifications.reset();
    this.router.navigate(['/']);
  }
}