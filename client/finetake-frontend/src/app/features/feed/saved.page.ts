import { Component, OnInit, inject, signal } from '@angular/core';

import { Post } from '../../core/models/models';
import { EmptyComponent, InViewDirective } from '../../shared/ui';
import { PostCardComponent } from './post-card.component';
import { Api } from '../../core/services/post.service';

@Component({
  selector: 'ft-saved', standalone: true, imports: [PostCardComponent, EmptyComponent, InViewDirective],
  template: `<div class="mx-auto max-w-xl space-y-5"><h1 class="text-2xl font-bold">Saved</h1>
    @for (p of posts(); track p.id) { <ft-post-card [post]="p" /> }
    @if (!loading() && !posts().length) { <div class="card"><ft-empty title="Nothing saved yet" hint="Tap the bookmark on any post to keep it here." /></div> }
    @if (cursor()) { <div (ftInView)="load()"></div> }</div>`,
})
export class SavedPage implements OnInit {
  private api = inject(Api);
  posts = signal<Post[]>([]); cursor = signal<string | null>(null); loading = signal(false);
  ngOnInit() { this.load(true); }
  load(first = false) {
    if (this.loading() || (!first && !this.cursor())) return;
    this.loading.set(true);
    this.api.saved(first ? null : this.cursor()).subscribe({ next: (p) => { this.posts.update((l) => [...l, ...p.items]); this.cursor.set(p.nextCursor); this.loading.set(false); }, error: () => this.loading.set(false) });
  }
}
