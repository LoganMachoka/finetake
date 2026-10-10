import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { Toast } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { AvatarComponent } from '../../shared/ui';

@Component({
  selector: 'ft-shell', standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, AvatarComponent],
  template: `
  <div class="min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
    <!-- Sidebar (desktop) -->
    <aside class="sticky top-0 hidden h-screen flex-col bg-ink px-4 py-6 text-white lg:flex">
      <a routerLink="/" class="px-3 font-display text-2xl font-extrabold tracking-tight">FINE<span class="text-gold">TAKE</span></a>
      <p class="px-3 text-xs text-mist">Capture. Edit. Print. Keep.</p>
      <nav class="mt-8 flex flex-col gap-1" aria-label="Main">
        @for (n of nav(); track n.path) {
          <a [routerLink]="n.path" routerLinkActive="bg-ink-3 text-gold" [routerLinkActiveOptions]="{ exact: n.path === '/' }"
             class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-white/80 transition hover:bg-ink-2 hover:text-white">
            <ft-icon [name]="n.icon" /> {{ n.label }}
          </a>
        }
      </nav>
      <a routerLink="/create" class="btn-gold mt-6 justify-start gap-3 px-3 py-3"><ft-icon name="plus" /> Create a post</a>
      <div class="mt-auto">
        @if (auth.user(); as u) {
          <div class="flex items-center gap-3 rounded-xl bg-ink-2 p-3">
            <ft-avatar [name]="u.displayName" [size]="36" />
            <div class="min-w-0 flex-1"><p class="truncate text-sm font-semibold">{{ u.displayName }}</p><a [routerLink]="['/creator', u.handle]" class="text-xs text-mist hover:text-gold">&#64;{{ u.handle }}</a></div>
            <button class="rounded-lg p-2 text-mist hover:bg-ink-3 hover:text-white" (click)="logout()" aria-label="Log out"><ft-icon name="logout" [size]="18" /></button>
          </div>
        } @else {
          <a routerLink="/login" class="btn-gold w-full">Log in</a>
          <a routerLink="/register" class="mt-2 block text-center text-sm text-mist hover:text-white">Create an account</a>
        }
      </div>
    </aside>

    <div class="min-w-0 pb-24 lg:pb-10">
      <header class="sticky top-0 z-30 flex items-center gap-3 bg-ink px-4 py-3 text-white lg:bg-paper/90 lg:px-8 lg:backdrop-blur">
        <a routerLink="/" class="font-display text-xl font-extrabold lg:hidden">FINE<span class="text-gold">TAKE</span></a>
        <form class="ml-auto flex w-full max-w-md items-center gap-2 rounded-xl bg-ink-2 px-3 py-2 lg:ml-0 lg:bg-white lg:text-ink lg:ring-1 lg:ring-ink/10" (submit)="$event.preventDefault(); search(q.value)" role="search">
          <ft-icon name="search" [size]="18" />
          <input #q class="w-full bg-transparent text-sm placeholder:text-mist focus:outline-none" placeholder="Search photographers, editors, studios" aria-label="Search creators" />
        </form>
        @if (!auth.isAuthed()) { <a routerLink="/login" class="btn-gold lg:hidden">Log in</a> }
      </header>
      <main class="px-4 py-5 lg:px-8"><router-outlet /></main>
    </div>
  </div>

  <!-- Bottom bar (mobile) -->
  <nav class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-end border-t border-white/10 bg-ink pb-[env(safe-area-inset-bottom)] text-white lg:hidden" aria-label="Main">
    @for (n of mobileNav(); track n.path) {
      @if (n.path === '/create') {
        <a routerLink="/create" class="mx-auto -mt-5 grid h-14 w-14 place-items-center rounded-full bg-gold text-ink shadow-lg ring-4 ring-ink" aria-label="Create a post"><ft-icon name="plus" [size]="26" /></a>
      } @else {
        <a [routerLink]="n.path" routerLinkActive="text-gold" [routerLinkActiveOptions]="{ exact: n.path === '/' }" class="flex flex-col items-center gap-0.5 py-2.5 text-[11px] text-white/70">
          <ft-icon [name]="n.icon" [size]="22" /> {{ n.label }}
        </a>
      }
    }
  </nav>

  @if (toast.msg(); as t) {
    <div role="status" class="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg lg:bottom-8"
         [class]="t.kind === 'ok' ? 'bg-ink text-white' : 'bg-red-600 text-white'">{{ t.text }}</div>
  }`,
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  readonly toast = inject(Toast);
  private readonly router = inject(Router);

  nav() {
    const base = [
      { path: '/', label: 'Home', icon: 'home' }, { path: '/discover', label: 'Discover', icon: 'compass' },
      { path: '/my-photos', label: 'My photos', icon: 'image' }, { path: '/saved', label: 'Saved', icon: 'bookmark' },
    ];
    return this.auth.isCreator() ? [...base, { path: '/studio', label: 'Studio', icon: 'camera' }] : base;
  }
  mobileNav() {
    return [
      { path: '/', label: 'Home', icon: 'home' }, { path: '/discover', label: 'Discover', icon: 'compass' }, { path: '/create', label: 'Create', icon: 'plus' },
      { path: '/my-photos', label: 'Photos', icon: 'image' },
      this.auth.isAuthed() ? { path: '/creator/' + this.auth.user()!.handle, label: 'Profile', icon: 'user' } : { path: '/login', label: 'Log in', icon: 'user' },
    ];
  }
  search(q: string) { this.router.navigate(['/discover'], { queryParams: { q: q.trim() || null } }); }
  async logout() { await this.auth.logout(); this.router.navigate(['/']); }
}
