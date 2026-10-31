// gallery.component.ts
import { Component, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { GalleryDetail, GalleryPhoto } from '../../core/models/models';
import { IconComponent } from '../../shared/icon.component';
import { PhotoViewerComponent } from '../../shared/photo-viewer.component';
import { EmptyComponent, VerifiedComponent } from '../../shared/ui';
import { PaywallComponent } from './paywall.component';
import { Api } from '../../core/services/post.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'ft-gallery',
  standalone: true,
  imports: [RouterLink, IconComponent, PaywallComponent, PhotoViewerComponent, EmptyComponent, VerifiedComponent],
  templateUrl: './gallery.component.html',
})
export class GalleryPage {
  id = input.required<string>();
  private api = inject(Api);
  private auth = inject(AuthService);
  private router = inject(Router);
  g = signal<GalleryDetail | null>(null);
  missing = signal(false);
  paying = signal<GalleryPhoto | null>(null);
  viewing = signal<string | null>(null);

  constructor() {
    effect(
      () => {
        this.g.set(null);
        this.missing.set(false);
        this.api.gallery(this.id()).subscribe({
          next: (g) => this.g.set(g),
          error: () => this.missing.set(true),
        });
      },
      { allowSignalWrites: true },
    );
  }

  open(p: GalleryPhoto) {
    if (p.unlocked) return this.viewing.set(p.id);
    if (!this.auth.isAuthed()) {
      this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    this.paying.set(p);
  }

  onUnlocked(photoId: string) {
    this.g.update(
      (g) =>
        g && {
          ...g,
          photos: g.photos.map((p) => (p.id === photoId ? { ...p, unlocked: true } : p)),
        },
    );
    this.paying.set(null);
    this.viewing.set(photoId);
  }
}