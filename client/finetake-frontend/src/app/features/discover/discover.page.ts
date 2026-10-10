import { Component, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Creator } from '../../core/models';
import { Toast } from '../../core/toast.service';
import { AvatarComponent, EmptyComponent, InViewDirective, VerifiedComponent } from '../../shared/ui';

@Component({
  selector: 'ft-discover', standalone: true, imports: [RouterLink, AvatarComponent, VerifiedComponent, EmptyComponent, InViewDirective],
  template: `
  <div class="mx-auto max-w-5xl">
    <h1 class="text-2xl font-bold">Discover creators</h1>
    @if (q()) { <p class="mt-1 text-sm text-mist">Results for "{{ q() }}"</p> }
    <div class="my-4 flex gap-2 overflow-x-auto" role="tablist" aria-label="Creator type">
      @for (r of roles; track r.id) {
        <button role="tab" [attr.aria-selected]="role() === r.id" (click)="role.set(r.id); reload()" class="shrink-0 rounded-full px-4 py-2 text-sm font-semibold"
          [class]="role() === r.id ? 'bg-gold text-ink' : 'bg-white ring-1 ring-ink/10 hover:bg-ink/5'">{{ r.label }}</button>
      }
    </div>
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      @for (c of items(); track c.id) {
        <article class="card flex flex-col items-center p-5 text-center">
          <ft-avatar [src]="c.avatarUrl" [name]="c.displayName" [size]="72" />
          <a [routerLink]="['/creator', c.handle]" class="mt-3 flex items-center gap-1.5 font-display text-lg font-bold hover:underline">{{ c.displayName }} @if (c.verified) { <ft-verified /> }</a>
          <p class="text-xs text-mist">&#64;{{ c.handle }} · {{ roleLabel(c.role) }}</p>
          @if (c.bio) { <p class="mt-2 line-clamp-2 text-sm text-ink/70">{{ c.bio }}</p> }
          <p class="mt-2 text-xs text-mist">{{ c.followerCount }} followers · {{ c.postCount }} posts</p>
          <button class="mt-4 w-full" [class]="c.isFollowing ? 'btn-ghost' : 'btn-dark'" (click)="follow(c)">{{ c.isFollowing ? 'Following' : 'Follow' }}</button>
        </article>
      }
    </div>
    @if (!loading() && !items().length) { <div class="card mt-4"><ft-empty title="No creators found" hint="Try a different name or category." /></div> }
    @if (cursor()) { <div (ftInView)="load()"></div> }
  </div>`,
})
export class DiscoverPage {
  q = input<string>();
  private api = inject(Api); private auth = inject(AuthService); private router = inject(Router); private toast = inject(Toast);
  readonly roles = [{ id: '', label: 'All' }, { id: 'PHOTOGRAPHER', label: 'Photographers' }, { id: 'EDITOR', label: 'Editors' }, { id: 'STUDIO', label: 'Studios' }];
  role = signal(''); items = signal<Creator[]>([]); cursor = signal<string | null>(null); loading = signal(false);
  private gen = 0;
  constructor() { effect(() => { this.q(); this.reload(); }, { allowSignalWrites: true }); }

  roleLabel(r: string) { return r === 'PHOTOGRAPHER' ? 'Photographer' : r === 'EDITOR' ? 'Editor' : 'Studio'; }
  reload() { this.items.set([]); this.cursor.set(null); this.gen++; this.loading.set(false); this.load(true); }
  load(first = false) {
    if (this.loading() || (!first && !this.cursor())) return;
    const g = this.gen; this.loading.set(true);
    this.api.creators(this.q(), this.role() || undefined, first ? null : this.cursor()).subscribe({
      next: (p) => { if (g !== this.gen) return; this.items.update((l) => [...l, ...p.items]); this.cursor.set(p.nextCursor); this.loading.set(false); },
      error: (e) => { this.loading.set(false); this.toast.error(e); },
    });
  }
  follow(c: Creator) {
    if (!this.auth.isAuthed()) { this.router.navigate(['/login'], { queryParams: { returnUrl: '/discover' } }); return; }
    const on = !c.isFollowing; c.isFollowing = on; c.followerCount += on ? 1 : -1;
    this.api.follow(c.handle, on).subscribe({ error: (e) => { c.isFollowing = !on; c.followerCount += on ? -1 : 1; this.toast.error(e); } });
  }
}
