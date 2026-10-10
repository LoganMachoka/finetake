import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CommentItem } from '../../core/models';
import { Toast } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { AvatarComponent, EmptyComponent, TimeAgoPipe, VerifiedComponent } from '../../shared/ui';

@Component({
  selector: 'ft-comments', standalone: true,
  imports: [FormsModule, RouterLink, IconComponent, AvatarComponent, VerifiedComponent, TimeAgoPipe, EmptyComponent],
  template: `
  <div class="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 sm:items-center" (click)="closed.emit()">
    <div class="flex max-h-[85vh] w-full max-w-lg flex-col rounded-t-3xl bg-white sm:rounded-3xl" role="dialog" aria-modal="true" aria-label="Comments" (click)="$event.stopPropagation()">
      <div class="flex items-center justify-between border-b border-ink/10 px-5 py-4">
        <h2 class="text-lg font-bold">Comments ({{ total() }})</h2>
        <button class="rounded-lg p-1.5 hover:bg-ink/5" (click)="closed.emit()" aria-label="Close"><ft-icon name="x" /></button>
      </div>
      <ul class="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        @for (c of items(); track c.id) {
          <li class="flex gap-3">
            <ft-avatar [src]="c.author.avatarUrl" [name]="c.author.displayName" [size]="34" />
            <div class="min-w-0">
              <p class="text-sm"><a [routerLink]="['/creator', c.author.handle]" (click)="closed.emit()" class="font-semibold">{{ c.author.displayName }}</a>
                @if (c.author.verified) { <ft-verified /> } <span class="ml-1 text-xs text-mist">{{ c.createdAt | timeAgo }}</span></p>
              <p class="mt-0.5 whitespace-pre-line break-words text-sm">{{ c.body }}</p>
            </div>
          </li>
        } @empty { @if (!loading()) { <ft-empty title="No comments yet" hint="Say something kind about this work." /> } }
        @if (cursor()) { <button class="btn-ghost w-full" (click)="load()">Load more</button> }
      </ul>
      <form class="flex gap-2 border-t border-ink/10 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" (submit)="$event.preventDefault(); send()">
        <input class="field" [(ngModel)]="text" name="c" maxlength="1000" placeholder="Add a comment" aria-label="Add a comment" />
        <button class="btn-gold" [disabled]="!text.trim() || busy()">Post</button>
      </form>
    </div>
  </div>`,
})
export class CommentsComponent implements OnInit {
  postId = input.required<string>();
  closed = output<void>();
  added = output<void>();
  private api = inject(Api); private auth = inject(AuthService); private router = inject(Router); private toast = inject(Toast);
  items = signal<CommentItem[]>([]); cursor = signal<string | null>(null); loading = signal(false); busy = signal(false); total = signal(0);
  text = '';

  ngOnInit() { this.load(); }
  load() {
    this.loading.set(true);
    this.api.comments(this.postId(), this.cursor()).subscribe({
      next: (p) => { this.items.update((l) => [...l, ...p.items]); this.cursor.set(p.nextCursor); this.total.set(this.items().length + (p.nextCursor ? 1 : 0)); this.loading.set(false); },
      error: (e) => { this.loading.set(false); this.toast.error(e); },
    });
  }
  send() {
    if (!this.auth.isAuthed()) { this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } }); this.closed.emit(); return; }
    const body = this.text.trim(); if (!body) return;
    this.busy.set(true);
    this.api.addComment(this.postId(), body).subscribe({
      next: (c) => {
        const u = this.auth.user()!;
        this.items.update((l) => [{ id: c.id, body: c.body, createdAt: c.createdAt, author: { id: u.id, handle: u.handle, displayName: u.displayName, verified: u.verified, avatarUrl: null } }, ...l]);
        this.total.update((n) => n + 1); this.text = ''; this.busy.set(false); this.added.emit();
      },
      error: (e) => { this.busy.set(false); this.toast.error(e); },
    });
  }
}
