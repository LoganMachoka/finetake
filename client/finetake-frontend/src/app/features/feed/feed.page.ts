import { Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Creator, Post } from '../../core/models';
import { Toast } from '../../core/toast.service';
import { AvatarComponent, EmptyComponent, InViewDirective, VerifiedComponent } from '../../shared/ui';
import { PostCardComponent } from './post-card.component';

const SECTIONS = [
  { id: 'FOR_YOU', label: 'For you' }, { id: 'FOLLOWING', label: 'Following' }, { id: 'PHOTOGRAPHERS', label: 'Photographers' },
  { id: 'EDITORS', label: 'Editors' }, { id: 'STUDIOS', label: 'Studios' }, { id: 'POPULAR', label: 'Popular' },
];

@Component({
  selector: 'ft-feed', standalone: true,
  imports: [PostCardComponent, RouterLink, AvatarComponent, VerifiedComponent, EmptyComponent, InViewDirective],
  template: `
  <div class="mx-auto grid max-w-5xl gap-6 xl:grid-cols-[minmax(0,640px)_300px]">
    <section class="min-w-0">
      <div class="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="tablist" aria-label="Feed sections">
        @for (s of sections; track s.id) {
          <button role="tab" [attr.aria-selected]="section() === s.id" (click)="select(s.id)"
            class="shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition" [class]="section() === s.id ? 'bg-gold text-ink' : 'bg-white text-ink/70 ring-1 ring-ink/10 hover:bg-ink/5'">{{ s.label }}</button>
        }
      </div>
      <div class="space-y-5">
        @for (p of posts(); track p.id) { <ft-post-card [post]="p" /> }
        @if (!loading() && !posts().length) {
          <div class="card"><ft-empty [title]="section() === 'FOLLOWING' ? 'Nothing here yet' : 'No posts yet'" [hint]="section() === 'FOLLOWING' ? 'Follow photographers and editors to fill this feed.' : 'Be the first to share something.'">
            <a [routerLink]="section() === 'FOLLOWING' ? '/discover' : '/create'" class="btn-gold mt-4">{{ section() === 'FOLLOWING' ? 'Find creators' : 'Create a post' }}</a></ft-empty></div>
        }
        @if (loading()) { <div class="card h-72 animate-pulse bg-white/60"></div> }
        @if (cursor()) { <div (ftInView)="more()"></div> }
      </div>
    </section>

    <aside class="hidden space-y-4 xl:block">
      <div class="card sticky top-20 p-4">
        <div class="mb-3 flex items-center justify-between"><h2 class="font-display text-base font-bold">Trending creators</h2><a routerLink="/discover" class="text-xs font-semibold text-gold-dark">See all</a></div>
        <ul class="space-y-3">
          @for (c of creators(); track c.id) {
            <li class="flex items-center gap-3">
              <ft-avatar [src]="c.avatarUrl" [name]="c.displayName" [size]="40" />
              <div class="min-w-0 flex-1"><a [routerLink]="['/creator', c.handle]" class="flex items-center gap-1 text-sm font-semibold hover:underline"><span class="truncate">{{ c.displayName }}</span>@if (c.verified) { <ft-verified /> }</a>
                <p class="text-xs text-mist">{{ c.followerCount }} followers</p></div>
              <button class="btn-dark px-3 py-1.5 text-xs" (click)="follow(c)">{{ c.isFollowing ? 'Following' : 'Follow' }}</button>
            </li>
          } @empty { <li class="text-sm text-mist">Creators will appear here as they join.</li> }
        </ul>
      </div>
    </aside>
  </div>`,
})
export class FeedPage implements OnInit {
  private api = inject(Api); private auth = inject(AuthService); private router = inject(Router); private toast = inject(Toast);
  readonly sections = SECTIONS;
  section = signal('FOR_YOU'); posts = signal<Post[]>([]); cursor = signal<string | null>(null); loading = signal(false);
  creators = signal<Creator[]>([]);
  private gen = 0;

  ngOnInit() {
    this.reset();
    this.api.creators(undefined, undefined, null).subscribe({ next: (p) => this.creators.set(p.items.slice(0, 5)), error: () => undefined });
  }
  select(id: string) {
    if (id === 'FOLLOWING' && !this.auth.isAuthed()) { this.router.navigate(['/login'], { queryParams: { returnUrl: '/' } }); return; }
    this.section.set(id); this.reset();
  }
  private reset() { this.posts.set([]); this.cursor.set(null); this.gen++; this.more(true); }
  more(first = false) {
    if (this.loading() || (!first && !this.cursor())) return;
    const g = this.gen; this.loading.set(true);
    this.api.feed(this.section(), first ? null : this.cursor()).subscribe({
      next: (p) => { if (g !== this.gen) return; this.posts.update((l) => [...l, ...p.items]); this.cursor.set(p.nextCursor); this.loading.set(false); },
      error: (e) => { if (g !== this.gen) return; this.loading.set(false); this.toast.error(e); },
    });
  }
  follow(c: Creator) {
    if (!this.auth.isAuthed()) { this.router.navigate(['/login']); return; }
    const on = !c.isFollowing; c.isFollowing = on; c.followerCount += on ? 1 : -1;
    this.api.follow(c.handle, on).subscribe({ error: (e) => { c.isFollowing = !on; c.followerCount += on ? -1 : 1; this.toast.error(e); } });
  }
}
