
import {
  Component,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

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
  imports: [
    RouterLink,
    IconComponent,
    PaywallComponent,
    PhotoViewerComponent,
    EmptyComponent,
    VerifiedComponent,
  ],
  templateUrl: './gallery.component.html',
})
export class GalleryPage {
  id = input.required<string>();

  private readonly api = inject(Api);
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  g = signal<GalleryDetail | null>(null);
  missing = signal(false);
  paying = signal<GalleryPhoto | null>(null);
  viewing = signal<string | null>(null);

  constructor() {
    effect((onCleanup) => {
      const galleryId = this.id();

      this.g.set(null);
      this.missing.set(false);

      const requests = new Subscription();
      const objectUrls = new Set<string>();

      onCleanup(() => {
        requests.unsubscribe();

        // Release generated Blob URLs when leaving the gallery
        // or loading another gallery.
        objectUrls.forEach((url) => URL.revokeObjectURL(url));
        objectUrls.clear();
      });

      requests.add(
        this.api.gallery(galleryId).subscribe({

          next: (gallery) => {
            // Keep the original URLs for authenticated HttpClient requests.
            const originalPhotos = gallery.photos;
          
            // Do not expose protected URLs directly to the HTML template.
            this.g.set({
              ...gallery,
              photos: originalPhotos.map((photo) => ({
                ...photo,
                thumbnailUrl: '',
              })),
            });
          
            originalPhotos.forEach((photo) => {
              requests.add(
                this.http
                  .get(photo.thumbnailUrl, {
                    responseType: 'blob',
                  })
                  .subscribe({
                    next: (blob) => {
                      const objectUrl = URL.createObjectURL(blob);
                      objectUrls.add(objectUrl);
          
                      this.g.update((current) => {
                        if (!current || current.id !== galleryId) {
                          return current;
                        }
          
                        return {
                          ...current,
                          photos: current.photos.map((item) =>
                            item.id === photo.id
                              ? {
                                  ...item,
                                  thumbnailUrl: objectUrl,
                                }
                              : item,
                          ),
                        };
                      });
                    },
                    error: (error) => {
                      console.error(
                        `[GALLERY THUMBNAIL] Failed to load ${photo.id}`,
                        error,
                      );
                    },
                  }),
              );
            });
          },
          
          error: (error) => {
            console.error('[GALLERY] Failed to load gallery', error);
            this.missing.set(true);
          },
        }),
      );
    });
  }

  open(p: GalleryPhoto) {
    if (p.unlocked) {
      return this.viewing.set(p.id);
    }

    if (!this.auth.isAuthed()) {
      this.router.navigate(['/login'], {
        queryParams: { returnUrl: this.router.url },
      });
      return;
    }

    this.paying.set(p);
  }

  onUnlocked(photoId: string) {
    this.g.update(
      (g) =>
        g && {
          ...g,
          photos: g.photos.map((p) =>
            p.id === photoId ? { ...p, unlocked: true } : p,
          ),
        },
    );

    this.paying.set(null);
    this.viewing.set(photoId);
  }
}
