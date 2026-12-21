import { Component, OnDestroy, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription, filter } from 'rxjs';

import { Toast } from '../../core/services/toast.service';
import { AvatarComponent } from '../../shared/ui';
import { AuthService } from '../../core/services/auth.service';
import { NotificationBadgeComponent } from '../notifications/notification-badge.component';
import { NotificationStore } from '../../core/services/notification.store';

export interface NavItem {
  path: string;
  label: string;
  icon: string;
}

/** Items pinned to the mobile bottom bar. */
export const MOBILE_NAV: NavItem[] = [
  { path: '/', label: 'Home', icon: 'home' },
  { path: '/discover', label: 'Discover', icon: 'explore' },
  { path: '/shared-galleries', label: 'Shared', icon: 'lock' },
  { path: '/my-photos', label: 'Photos', icon: 'image' },
  { path: '/messages', label: 'Messages', icon: 'chat' },
];

/** Full navigation for a given role. */
export function buildNav(role?: string | null): NavItem[] {
  const base: NavItem[] = [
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

  if (role === 'PHOTOGRAPHER') {
    return [
      ...base,
      { path: '/photographer/dashboard', label: 'Dashboard', icon: 'dashboard' },
      { path: '/studio', label: 'Studio', icon: 'camera' },
      { path: '/photographer/services/new', label: 'Create service', icon: 'add_business' },
      { path: '/photographer/services', label: 'My services', icon: 'business_center' },
      { path: '/photographer/bookings', label: 'Booking requests', icon: 'calendar_month' },
      { path: '/photographer/availability', label: 'Availability', icon: 'calendar_month' },
    ];
  }

  if (role === 'EDITOR') {
    return [
      ...base,
      { path: '/editor/dashboard', label: 'Dashboard', icon: 'dashboard' },
    ];
  }

  if (role === 'STUDIO') {
    return [
      ...base,
      { path: '/studio/dashboard', label: 'Dashboard', icon: 'dashboard' },
      { path: '/studio', label: 'Studio', icon: 'camera' },
    ];
  }

  if (role === 'SUPER_ADMIN') {
    return [
      ...base,
      { path: '/admin/dashboard', label: 'Admin Dashboard', icon: 'dashboard' },
    ];
  }

  return base;
}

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
  host: {
    '(document:keydown.escape)': 'onEscapeKey()',
  },
})
export class ShellComponent implements OnDestroy {
  readonly auth = inject(AuthService);
  readonly toast = inject(Toast);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationStore);

  readonly menuOpen = signal(false);
  private readonly navSub: Subscription;

  constructor() {
    this.navSub = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(() => this.closeMenu());

    effect(() => {
      if (this.menuOpen()) {
        document.body.classList.add('overflow-hidden', 'lg:overflow-auto');
      } else {
        document.body.classList.remove('overflow-hidden', 'lg:overflow-auto');
      }
    });
  }

  ngOnDestroy() {
    this.navSub.unsubscribe();
    document.body.classList.remove('overflow-hidden', 'lg:overflow-auto');
  }

  nav(): NavItem[] {
    return buildNav(this.auth.user()?.role);
  }

  mobileNav(): NavItem[] {
    return MOBILE_NAV;
  }

  toggleMenu() {
    this.menuOpen.update((open) => !open);
  }

  closeMenu() {
    this.menuOpen.set(false);
  }

  onEscapeKey() {
    if (this.menuOpen()) {
      this.closeMenu();
    }
  }

  search(q: string) {
    this.closeMenu();
    this.router.navigate(['/discover'], {
      queryParams: { q: q.trim() || null },
    });
  }

  async logout() {
    this.closeMenu();
    await this.auth.logout();
    this.notifications.reset();
    this.router.navigate(['/']);
  }
}