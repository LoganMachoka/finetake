import { Component, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Post } from '../../core/models';
import { Toast } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { AvatarComponent, TimeAgoPipe, VerifiedComponent } from '../../shared/ui';
import { CommentsComponent } from './comments.component';

@Component({
  selector: 'ft-post-card', standalone: true,
  imports: [RouterLink, IconComponent, AvatarComponent, VerifiedComponent, TimeAgoPipe, CommentsComponent],
  template: `
  @let p = post();
  <article class="card overflow-hidden">
    <header class="flex items-center gap-3 p-4">
      <ft-avatar [src]="p.author.avatarUrl" [name]="p.author.displayName" [size]="42" />
      <div class="min-w-0 flex-1">
        <a [routerLink]="['/creator', p.author.handle]" class="flex items-center gap-1.5 font-semibold hover:underline"><span class="truncate">{{ p.author.displayName }}</span>@if (p.author.verified) { <ft-verified /> }</a>
        <p class="truncate text-xs text-mist">{{ p.createdAt | timeAgo }}@if (p.location) { , {{ p.location }} }</p>
      </div>
    </header>

    <div class="relative bg-ink">
      <div class="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]" (scroll)="onScroll($event)" tabindex="0" [attr.aria-label]="'Photos by ' + p.author.displayName">
        @for (m of p.media; track m.url) {
          <img [src]="m.url" [attr.width]="m.width" [attr.height]="m.height" loading="lazy" decoding="async" alt="Photo by {{ p.author.displayName }}" class="max-h-[640px] w-full shrink-0 snap-center object-cover" />
        }
      </div>
      @if (p.media.length > 1) { <span class="absolute right-3 top-3 rounded-full bg-ink/70 px-2.5 py-1 text-xs font-medium text-white">{{ idx() + 1 }}/{{ p.media.length }}</span> }
    </div>

    <div class="space-y-3 p-4">
      <div class="flex items-center gap-1">
        <button class="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium hover:bg-ink/5" [class.text-red-500]="p.likedByMe" (click)="toggleLike()" [attr.aria-pressed]="p.likedByMe" aria-label="Like">
          <ft-icon name="heart" [filled]="p.likedByMe" /> {{ p.likeCount }}</button>
        <button class="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium hover:bg-ink/5" (click)="comments.set(true)" aria-label="Comments"><ft-icon name="chat" /> {{ p.commentCount }}</button>
        <button class="ml-auto rounded-lg p-2 hover:bg-ink/5" [class.text-gold-dark]="p.savedByMe" (click)="toggleSave()" [attr.aria-pressed]="p.savedByMe" aria-label="Save"><ft-icon name="bookmark" [filled]="p.savedByMe" /></button>
      </div>
      <p class="whitespace-pre-line break-words text-sm"><a [routerLink]="['/creator', p.author.handle]" class="font-semibold">{{ p.author.handle }}</a> {{ p.caption }}</p>
      @switch (p.cta) {
        @case ('VIEW_GALLERY') { @if (p.gallery) { <a [routerLink]="['/gallery', p.gallery.id]" class="btn-gold w-full"><ft-icon name="image" [size]="18" /> View gallery ({{ p.gallery.photoCount }} photos)</a> } }
        @case ('BOOK_PHOTOGRAPHER') { <a [routerLink]="['/creator', p.author.handle]" class="btn-gold w-full">Book this photographer</a> }
        @case ('HIRE_EDITOR') { <a [routerLink]="['/creator', p.author.handle]" class="btn-gold w-full">Hire this editor</a> }
      }
    </div>
  </article>
  @if (comments()) { <ft-comments [postId]="p.id" (closed)="comments.set(false)" (added)="bump()" /> }`,
})
export class PostCardComponent {
  post = input.required<Post>();
  idx = signal(0); comments = signal(false);
  private api = inject(Api); private auth = inject(AuthService); private router = inject(Router); private toast = inject(Toast);

  /** Optimistic update: events/HTTP callbacks run in-zone, so the template re-renders. */
  private patch(p: Partial<Post>) { Object.assign(this.post(), p); }

  private guard() {
    if (this.auth.isAuthed()) return true;
    this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
    return false;
  }
  toggleLike() {
    if (!this.guard()) return;
    const p = this.post(); const on = !p.likedByMe;
    this.patch({ likedByMe: on, likeCount: p.likeCount + (on ? 1 : -1) });
    this.api.like(p.id, on).subscribe({ error: (e) => { this.patch({ likedByMe: !on, likeCount: p.likeCount }); this.toast.error(e); } });
  }
  toggleSave() {
    if (!this.guard()) return;
    const p = this.post(); const on = !p.savedByMe;
    this.patch({ savedByMe: on });
    this.api.save(p.id, on).subscribe({ next: () => this.toast.show(on ? 'Saved' : 'Removed from saved'), error: (e) => { this.patch({ savedByMe: !on }); this.toast.error(e); } });
  }
  bump() { this.patch({ commentCount: this.post().commentCount + 1 }); }
  onScroll(e: Event) { const el = e.target as HTMLElement; this.idx.set(Math.round(el.scrollLeft / el.clientWidth)); }
}
