import { Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Creator, Post } from '../../core/models';
import { Toast } from '../../core/toast.service';
import { AvatarComponent, EmptyComponent, InViewDirective, VerifiedComponent } from '../../shared/ui';
import { PostCardComponent } from './post-card.component';

const SECTIONS = [
  { id: 'FOR_YOU', label: 'For you' },
  { id: 'FOLLOWING', label: 'Following' },
  { id: 'PHOTOGRAPHERS', label: 'Photographers' },
  { id: 'EDITORS', label: 'Editors' },
  { id: 'STUDIOS', label: 'Studios' },
  { id: 'POPULAR', label: 'Popular' },
];

@Component({
  selector: 'ft-feed',
  standalone: true,
  imports: [
    PostCardComponent,
    RouterLink,
    AvatarComponent,
    VerifiedComponent,
    EmptyComponent,
    InViewDirective,
  ],
  template: `
    <!-- Main layout: center feed + right rail -->
    <div class="mx-auto grid max-w-7xl gap-6 lg:grid-cols-[1fr_320px]">
      
      <!-- ==================== CENTER FEED ==================== -->
      <section class="min-w-0">
        <!-- Section tabs (horizontal scroll on mobile) -->
        <div
          class="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-2 pt-4 [scrollbar-width:none] lg:mx-0 lg:px-0"
          role="tablist"
          aria-label="Feed sections"
        >
          @for (s of sections; track s.id) {
            <button
              role="tab"
              [attr.aria-selected]="section() === s.id"
              (click)="select(s.id)"
              class="shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold transition"
              [class]="
                section() === s.id
                  ? 'bg-gold text-ink'
                  : 'bg-white text-ink/70 ring-1 ring-ink/10 hover:bg-ink/5'
              "
            >
              {{ s.label }}
            </button>
          }
        </div>

        <!-- Posts -->
        <div class="space-y-5">
          @for (p of posts(); track p.id) {
            <ft-post-card [post]="p" />
          }

          <!-- Empty state -->
          @if (!loading() && !posts().length) {
            <div class="card bg-white">
              <ft-empty
                [title]="
                  section() === 'FOLLOWING'
                    ? 'Nothing here yet'
                    : 'No posts yet'
                "
                [hint]="
                  section() === 'FOLLOWING'
                    ? 'Follow photographers and editors to fill this feed.'
                    : 'Be the first to share something.'
                "
              >
                <a
                  [routerLink]="
                    section() === 'FOLLOWING' ? '/discover' : '/create'
                  "
                  class="btn-gold mt-4 inline-block"
                >
                  {{
                    section() === 'FOLLOWING'
                      ? 'Find creators'
                      : 'Create a post'
                  }}
                </a>
              </ft-empty>
            </div>
          }

          <!-- Skeleton loader -->
          @if (loading()) {
            <div class="card h-80 animate-pulse bg-white/60"></div>
            <div class="card h-80 animate-pulse bg-white/60"></div>
          }

          <!-- Infinite scroll trigger -->
          @if (cursor()) {
            <div (ftInView)="more()"></div>
          }
        </div>
      </section>

      <!-- ==================== RIGHT RAIL ==================== -->
      <aside class="hidden lg:block">
        <div class="sticky top-20 space-y-4">
          
          <!-- Trending creators card -->
          <div class="card bg-white p-4">
            <div class="mb-4 flex items-center justify-between">
              <h2 class="font-display text-base font-bold text-ink">
                Trending creators
              </h2>
              <a
                routerLink="/discover"
                class="text-xs font-semibold text-gold-dark hover:underline"
              >
                See all
              </a>
            </div>

            <ul class="space-y-3">
              @for (c of creators(); track c.id) {
                <li class="flex items-center gap-3">
                  <ft-avatar
                    [src]="c.avatarUrl"
                    [name]="c.displayName"
                    [size]="40"
                  />
                  <div class="min-w-0 flex-1">
                    <a
                      [routerLink]="['/creator', c.handle]"
                      class="flex items-center gap-1 text-sm font-semibold hover:underline"
                    >
                      <span class="truncate">{{ c.displayName }}</span>
                      @if (c.verified) {
                        <ft-verified />
                      }
                    </a>
                    <p class="text-xs text-mist">
                      {{ c.followerCount }} followers
                    </p>
                  </div>
                  <button
                    class="btn-dark whitespace-nowrap px-3 py-1.5 text-xs"
                    (click)="follow(c)"
                  >
                    {{ c.isFollowing ? 'Following' : 'Follow' }}
                  </button>
                </li>
              } @empty {
                <li class="text-sm text-mist">
                  Creators will appear here as they join.
                </li>
              }
            </ul>
          </div>

          <!-- Popular posts card (per design) -->
          <div class="card bg-white p-4">
            <div class="mb-4 flex items-center justify-between">
              <h2 class="font-display text-base font-bold text-ink">
                Popular posts
              </h2>
              <a
                routerLink="/discover"
                class="text-xs font-semibold text-gold-dark hover:underline"
              >
                See all
              </a>
            </div>
            <ul class="space-y-3 text-sm text-mist">
              <li class="flex items-center gap-2">
                <span class="text-gold">●</span>
                <span>Graduation at Chuka University</span>
              </li>
              <li class="flex items-center gap-2">
                <span class="text-gold">●</span>
                <span>Campus Vibes 2024</span>
              </li>
              <li class="flex items-center gap-2">
                <span class="text-gold">●</span>
                <span>Studio Setup: Vintage</span>
              </li>
            </ul>
          </div>

          <!-- Finetake campaign card -->
          <div class="card bg-gradient-to-br from-gold/20 to-gold/5 p-4">
            <h3 class="font-display text-sm font-bold text-ink">
              #FinetakeStories
            </h3>
            <p class="mt-1 text-xs text-ink/70">
              Share your graduation, campus, or studio moments.
            </p>
            <a
              routerLink="/create"
              class="btn-gold mt-3 inline-block px-4 py-1.5 text-xs"
            >
              Share your story
            </a>
          </div>
        </div>
      </aside>
    </div>
  `,
})
export class FeedPage implements OnInit {
  private api = inject(Api);
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(Toast);

  readonly sections = SECTIONS;
  section = signal('FOR_YOU');
  posts = signal<Post[]>([]);
  cursor = signal<string | null>(null);
  loading = signal(false);
  creators = signal<Creator[]>([]);

  private gen = 0;

  ngOnInit() {
    this.reset();
    // Load trending creators for the right rail
    this.api
      .creators(undefined, undefined, null)
      .subscribe({
        next: (p) => this.creators.set(p.items.slice(0, 5)),
        error: () => undefined,
      });
  }

  select(id: string) {
    if (id === 'FOLLOWING' && !this.auth.isAuthed()) {
      this.router.navigate(['/login'], { queryParams: { returnUrl: '/' } });
      return;
    }
    this.section.set(id);
    this.reset();
  }

  private reset() {
    this.posts.set([]);
    this.cursor.set(null);
    this.gen++;
    this.more(true);
  }

  more(first = false) {
    if (this.loading() || (!first && !this.cursor())) return;
    const g = this.gen;
    this.loading.set(true);

    this.api
      .feed(this.section(), first ? null : this.cursor())
      .subscribe({
        next: (p) => {
          if (g !== this.gen) return;
          this.posts.update((l) => [...l, ...p.items]);
          this.cursor.set(p.nextCursor);
          this.loading.set(false);
        },
        error: (e) => {
          if (g !== this.gen) return;
          this.loading.set(false);
          this.toast.error(e);
        },
      });
  }

  follow(c: Creator) {
    if (!this.auth.isAuthed()) {
      this.router.navigate(['/login']);
      return;
    }
    const on = !c.isFollowing;
    // Optimistic update
    c.isFollowing = on;
    c.followerCount += on ? 1 : -1;

    this.api.follow(c.handle, on).subscribe({
      error: (e) => {
        // Revert on error
        c.isFollowing = !on;
        c.followerCount += on ? -1 : 1;
        this.toast.error(e);
      },
    });
  }
}