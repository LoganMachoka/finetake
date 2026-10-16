// studio.component.ts
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { GalleryRow } from '../../core/models/models';
import { Toast } from '../../core/services/toast.service';
import { EmptyComponent } from '../../shared/ui';
import { Api } from '../../core/services/api.service';

@Component({
  selector: 'ft-studio',
  standalone: true,
  imports: [FormsModule, RouterLink, EmptyComponent],
  templateUrl: './studio.component.html',
})
export class StudioPage implements OnInit {
  private api = inject(Api);
  private toast = inject(Toast);
  galleries = signal<GalleryRow[]>([]);
  busy = signal(false);
  progress = signal<Record<string, string>>({});
  title = '';
  location = '';
  price = 150;

  ngOnInit() {
    this.refresh();
  }

  refresh() {
    this.api.myGalleries().subscribe((p) => this.galleries.set(p.items));
  }

  create() {
    this.busy.set(true);
    this.api
      .createGallery({
        title: this.title.trim(),
        location: this.location.trim() || undefined,
        priceKes: Number(this.price),
      })
      .subscribe({
        next: () => {
          this.title = '';
          this.location = '';
          this.busy.set(false);
          this.toast.show('Gallery created');
          this.refresh();
        },
        error: (e) => {
          this.busy.set(false);
          this.toast.error(e);
        },
      });
  }

  async upload(g: GalleryRow, e: Event) {
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []).filter(
      (f) =>
        ['image/jpeg', 'image/png', 'image/webp'].includes(f.type) &&
        f.size <= 25 * 1024 * 1024,
    );
    input.value = '';
    if (!files.length) {
      this.toast.show('Choose JPEG, PNG or WebP photos under 25 MB.', 'err');
      return;
    }
    let done = 0;
    for (let i = 0; i < files.length; i += 5) {
      // small batches stay under server limits and show progress
      const fd = new FormData();
      files.slice(i, i + 5).forEach((f) => fd.append('photos', f));
      this.progress.update((p) => ({ ...p, [g.id]: `Uploading ${done}/${files.length}` }));
      try {
        await new Promise<void>((res, rej) =>
          this.api.uploadPhotos(g.id, fd).subscribe({
            next: (r) => {
              done += r.uploaded;
              res();
            },
            error: rej,
          }),
        );
      } catch (err) {
        this.toast.error(err, 'An upload failed. Already uploaded photos are kept.');
        break;
      }
    }
    this.progress.update((p) => ({ ...p, [g.id]: '' }));
    this.toast.show(`${done} photo${done === 1 ? '' : 's'} uploaded`);
    this.refresh();
  }

  toggle(g: GalleryRow) {
    this.api.setPublished(g.id, !g.isPublished).subscribe({
      next: () => this.refresh(),
      error: (e) => this.toast.error(e),
    });
  }
}