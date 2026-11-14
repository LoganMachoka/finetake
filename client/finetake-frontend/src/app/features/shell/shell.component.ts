// shell.component.ts
import { Component, inject } from '@angular/core';
import {
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';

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
      { path: '/shared-galleries', label: 'Shared with me', icon: 'lock' },
      { path: '/messages', label: 'Messages', icon: 'chat' },
      { path: '/services', label: 'Book a photographer', icon: 'event' },
      { path: '/bookings', label: 'My bookings', icon: 'book_online' },
      { path: '/saved', label: 'Saved', icon: 'bookmark' },
      { path: '/stories', label: 'Stories', icon: 'auto_stories' },
    ];
  
    const role = this.auth.user()?.role;
  
    if (role === 'PHOTOGRAPHER') {
      return [
        ...base,
        {
          path: '/photographer/dashboard',
          label: 'Dashboard',
          icon: 'dashboard',
        },
        { path: '/studio', 
          label: 'Studio', 
          icon: 'camera' 
        },
        {
          path: '/photographer/services/new',
          label: 'Create service',
          icon: 'add_business',
        },
        {
          path: '/photographer/services',
          label: 'My services',
          icon: 'business_center',
        },
        {
          path: '/photographer/bookings',
          label: 'Booking requests',
          icon: 'calendar_month',
        },
        {
          path: '/photographer/availability',
          label: 'Availability',
          icon: 'calendar_month',
        },
      ];
    }
    if (role === 'EDITOR') {
      return [
        ...base,
        {
          path: '/editor/dashboard',
          label: 'Dashboard',
          icon: 'dashboard',
        },
      ];
    }
  
    // if (role === 'STUDIO') {
    //   return [
    //     ...base,
    //     { path: '/studio', label: 'Studio', icon: 'camera' },
    //   ];
    // }

    if (role === 'STUDIO') {
      return [
        ...base,
        {
          path: '/studio/dashboard',
          label: 'Dashboard',
          icon: 'dashboard',
        },
        {
          path: '/studio',
          label: 'Studio',
          icon: 'camera',
        },
      ];
    }

    if (role === 'SUPER_ADMIN') {
      return [
        ...base,
        {
          path: '/admin/dashboard',
          label: 'Admin Dashboard',
          icon: 'dashboard',
        },
      ];
    }
  
    return base;
  }

  mobileNav() {
    return [
      { path: '/', label: 'Home', icon: 'home' },
      { path: '/discover', label: 'Discover', icon: 'explore' },
      { path: '/shared-galleries', label: 'Shared', icon: 'lock' },
      { path: '/my-photos', label: 'Photos', icon: 'image' },
      { path: '/messages', label: 'Messages', icon: 'chat' },
    ];
  }

  search(q: string) {
    this.router.navigate(['/discover'], {
      queryParams: { q: q.trim() || null },
    });
  }

  async logout() {
    await this.auth.logout();
    this.notifications.reset();
    this.router.navigate(['/']);
  }
}