// shell.component.ts
import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { Toast } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { AvatarComponent } from '../../shared/ui';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'ft-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, AvatarComponent],
  templateUrl: './shell.component.html',
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  readonly toast = inject(Toast);
  private readonly router = inject(Router);

  nav() {
    const base = [
      { path: '/', label: 'Home', icon: 'home' },
      { path: '/discover', label: 'Discover', icon: 'compass' },
      { path: '/my-photos', label: 'My photos', icon: 'image' },
      { path: '/saved', label: 'Saved', icon: 'bookmark' },
      { path: '/stories', label: 'Stories', icon: 'bookmark' },
    ];
    return this.auth.isCreator()
      ? [...base, { path: '/studio', label: 'Studio', icon: 'camera' }]
      : base;
  }

  mobileNav() {
    return [
      { path: '/', label: 'Home', icon: 'home' },
      { path: '/discover', label: 'Discover', icon: 'compass' },
      { path: '/create', label: 'Create', icon: 'plus' },
      { path: '/my-photos', label: 'Photos', icon: 'image' },
      this.auth.isAuthed()
        ? { path: '/creator/' + this.auth.user()!.handle, label: 'Profile', icon: 'user' }
        : { path: '/login', label: 'Log in', icon: 'user' },
    ];
  }

  search(q: string) {
    this.router.navigate(['/discover'], { queryParams: { q: q.trim() || null } });
  }

  async logout() {
    await this.auth.logout();
    this.router.navigate(['/']);
  }
}