// feed.component.ts
import { Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { Creator, Post } from '../../core/models/models';
import { Toast } from '../../core/services/toast.service';
import {
  AvatarComponent,
  EmptyComponent,
  InViewDirective,
  VerifiedComponent,
} from '../../shared/ui';
import { PostCardComponent } from './post-card.component';
import { StoriesComponent } from '../stories/stories.component';
import { Api } from '../../core/services/post.service';
import { AuthService } from '../../core/services/auth.service';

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
    StoriesComponent,
  ],
  templateUrl: './feed.component.html',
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
    this.api
      .creators(undefined, undefined, null)
      .subscribe({
        next: (p) => this.creators.set(p.items.slice(0, 5)),
        error: () => undefined,
      });
  }

  select(id: string) {
    if (id === 'FOLLOWING' && !this.auth.isAuthed()) {
      this.toast.show('Sign in to see posts from creators you follow.', 'ok');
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
      this.toast.show('Sign in to follow creators.', 'ok');
      this.router.navigate(['/login'], {
        queryParams: { returnUrl: this.router.url },
      });
      return;
    }
    const on = !c.isFollowing;
    c.isFollowing = on;
    c.followerCount += on ? 1 : -1;

    this.api.follow(c.handle, on).subscribe({
      error: (e) => {
        c.isFollowing = !on;
        c.followerCount += on ? -1 : 1;
        this.toast.error(e);
      },
    });
  }
}