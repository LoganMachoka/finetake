import { Component, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { GalleryDetail, GalleryPhoto } from '../../core/models';
import { IconComponent } from '../../shared/icon.component';
import { PhotoViewerComponent } from '../../shared/photo-viewer.component';
import { EmptyComponent, VerifiedComponent } from '../../shared/ui';
import { PaywallComponent } from './paywall.component';

@Component({
  selector: 'ft-gallery', standalone: true,
  imports: [RouterLink, IconComponent, PaywallComponent, PhotoViewerComponent, EmptyComponent, VerifiedComponent],
  template: `
  <div class="mx-auto max-w-5xl">
    @if (g(); as g) {
      <header class="mb-5">
        <h1 class="text-3xl font-bold">{{ g.title }}</h1>
        <p class="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-mist">
          <a [routerLink]="['/creator', g.owner.handle]" class="inline-flex items-center gap-1.5 font-semibold text-ink hover:underline">{{ g.owner.displayName }} @if (g.owner.verified) { <ft-verified /> }</a>
          @if (g.location) { <span class="inline-flex items-center gap-1"><ft-icon name="pin" [size]="13" /> {{ g.location }}</span> }
          <span>{{ g.photos.length }} photos, KES {{ g.priceKes }} each</span></p>
        @if (g.description) { <p class="mt-2 max-w-2xl text-sm">{{ g.description }}</p> }
        <p class="mt-3 inline-flex items-center gap-2 rounded-xl bg-gold-soft px-3 py-2 text-sm"><ft-icon name="lock" [size]="16" /> Previews are low resolution and watermarked. Pay with M-Pesa to unlock the full photo.</p>
      </header>
      <ul class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        @for (p of g.photos; track p.id) {
          <li><button class="group relative block aspect-square w-full overflow-hidden rounded-xl bg-ink" (click)="open(p)" [attr.aria-label]="p.unlocked ? 'Open photo' : 'Unlock photo for KES ' + p.priceKes">
            <img [src]="p.thumbnailUrl" alt="" loading="lazy" decoding="async" class="h-full w-full object-cover transition group-hover:scale-105" />
            @if (!p.unlocked) { <span class="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-ink/90 to-transparent p-2 text-xs font-semibold text-white"><ft-icon name="lock" [size]="14" /> KES {{ p.priceKes }}</span> }
            @else { <span class="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-gold text-ink"><ft-icon name="check" [size]="14" /></span> }
          </button></li>
        } @empty { <li class="col-span-full"><div class="card"><ft-empty title="No photos yet" hint="The photographer has not uploaded photos to this gallery." /></div></li> }
      </ul>
    } @else if (missing()) { <div class="card"><ft-empty title="Gallery not found" hint="It may be unpublished or removed."><a routerLink="/discover" class="btn-gold mt-4">Discover creators</a></ft-empty></div> }
  </div>
  @if (paying(); as p) { <ft-paywall [photo]="p" (closed)="paying.set(null)" (unlocked)="onUnlocked($event)" /> }
  @if (viewing(); as id) { <ft-photo-viewer [photoId]="id" (closed)="viewing.set(null)" /> }`,
})
export class GalleryPage {
  id = input.required<string>();
  private api = inject(Api); private auth = inject(AuthService); private router = inject(Router);
  g = signal<GalleryDetail | null>(null); missing = signal(false); paying = signal<GalleryPhoto | null>(null); viewing = signal<string | null>(null);

  constructor() { effect(() => { this.g.set(null); this.missing.set(false); this.api.gallery(this.id()).subscribe({ next: (g) => this.g.set(g), error: () => this.missing.set(true) }); }, { allowSignalWrites: true }); }

  open(p: GalleryPhoto) {
    if (p.unlocked) return this.viewing.set(p.id);
    if (!this.auth.isAuthed()) { this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } }); return; }
    this.paying.set(p);
  }
  onUnlocked(photoId: string) {
    this.g.update((g) => g && { ...g, photos: g.photos.map((p) => (p.id === photoId ? { ...p, unlocked: true } : p)) });
    this.paying.set(null); this.viewing.set(photoId);
  }
}
