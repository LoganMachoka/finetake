import { Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

import { GalleryRow } from '../../core/models/models';
import { Toast } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { Api } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';

// Must match PostsController / FinetakeUploadType.POST_IMAGE on the backend.
const MAX_FILES = 10;
const MAX_BYTES = 10 * 1024 * 1024;
const OK = ['image/jpeg', 'image/png', 'image/webp'];

@Component({
  selector: 'ft-compose',
  standalone: true,
  imports: [FormsModule, IconComponent],
  template: `
  <form class="card mx-auto max-w-xl space-y-4 p-5" (submit)="$event.preventDefault(); publish()">
    <h1 class="text-2xl font-bold">Create a post</h1>
    <div class="grid grid-cols-3 gap-2">
      @for (p of previews(); track p.url; let i = $index) {
        <div class="relative aspect-square overflow-hidden rounded-xl bg-ink">
          <img [src]="p.url" alt="" class="h-full w-full object-cover" />
          <button type="button" class="absolute right-1.5 top-1.5 rounded-full bg-ink/80 p-1 text-white"
                  [disabled]="busy()" (click)="remove(i)" aria-label="Remove photo">
            <ft-icon name="x" [size]="14" />
          </button>
        </div>
      }
      @if (previews().length < maxFiles) {
        <label class="grid aspect-square cursor-pointer place-items-center rounded-xl border-2 border-dashed border-ink/20 text-center text-xs text-mist hover:border-gold">
          <span><ft-icon name="plus" [size]="24" /><span class="block">Add photos</span></span>
          <input type="file" class="sr-only" accept="image/jpeg,image/png,image/webp" multiple
                 [disabled]="busy()" (change)="pick($event)" />
        </label>
      }
    </div>
    <p class="text-xs text-mist">{{ previews().length }}/{{ maxFiles }} photos · JPEG, PNG or WebP · up to 10 MB each</p>

    <label class="block text-sm font-medium">Caption
      <textarea class="field mt-1 min-h-28" name="caption" [(ngModel)]="caption" maxlength="2200" required
                placeholder="Tell the story behind these photos"></textarea>
    </label>
    <label class="block text-sm font-medium">Location (optional)
      <input class="field mt-1" name="location" [(ngModel)]="location" maxlength="120" />
    </label>

    @if (auth.isCreator() && galleries().length) {
      <label class="block text-sm font-medium">Link a gallery (optional)
        <select class="field mt-1" name="gallery" [(ngModel)]="galleryId">
          <option value="">No gallery</option>
          @for (g of galleries(); track g.id) { <option [value]="g.id">{{ g.title }}</option> }
        </select>
      </label>
    }
    @if (auth.isCreator() && !galleries().length) {
      <p class="text-xs text-mist">Publish a gallery in your studio to link it to posts.</p>
    }

    <button class="btn-gold w-full" [disabled]="!canPublish()">{{ busy() ? 'Publishing…' : 'Publish' }}</button>
  </form>`,
})
export class ComposePage implements OnDestroy {
  readonly auth = inject(AuthService);
  private api = inject(Api);
  private router = inject(Router);
  private toast = inject(Toast);

  readonly maxFiles = MAX_FILES;
  files: File[] = [];
  previews = signal<{ url: string }[]>([]);
  busy = signal(false);
  galleries = signal<GalleryRow[]>([]);
  caption = '';
  location = '';
  galleryId = '';

  constructor() {
    if (this.auth.isCreator()) {
      this.api.myGalleries().subscribe((p) => this.galleries.set(p.items.filter((g: GalleryRow) => g.isPublished)));
    }
  }

  ngOnDestroy() {
    this.previews().forEach((p) => URL.revokeObjectURL(p.url));
  }

  canPublish() {
    return !this.busy() && this.files.length > 0 && !!this.caption.trim();
  }

  pick(e: Event) {
    const input = e.target as HTMLInputElement;

    for (const f of Array.from(input.files ?? [])) {
      if (this.files.length >= MAX_FILES) {
        this.toast.show(`You can add up to ${MAX_FILES} photos.`, 'err');
        break;
      }
      if (!OK.includes(f.type)) {
        this.toast.show(`${f.name}: use JPEG, PNG or WebP.`, 'err');
        continue;
      }
      if (f.size > MAX_BYTES) {
        this.toast.show(`${f.name} is larger than 10 MB.`, 'err');
        continue;
      }
      if (this.files.some((x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified)) {
        continue; // same photo picked twice
      }
      this.files.push(f);
      this.previews.update((l) => [...l, { url: URL.createObjectURL(f) }]);
    }
    input.value = '';
  }

  remove(i: number) {
    URL.revokeObjectURL(this.previews()[i].url);
    this.files.splice(i, 1);
    this.previews.update((l) => l.filter((_, x) => x !== i));
  }

  publish() {
    if (!this.canPublish()) return;

    const role = this.auth.user()?.role;
    const fd = new FormData();
    fd.set('caption', this.caption.trim());
    if (this.location.trim()) fd.set('location', this.location.trim());

    if (this.galleryId) {
      fd.set('galleryId', this.galleryId);
      fd.set('cta', 'VIEW_GALLERY');
    } else if (role === 'PHOTOGRAPHER') {
      fd.set('cta', 'BOOK_PHOTOGRAPHER');
    } else if (role === 'EDITOR') {
      fd.set('cta', 'HIRE_EDITOR');
    }

    this.files.forEach((f) => fd.append('media', f));

    this.busy.set(true);
    this.api.createPost(fd).subscribe({
      next: () => {
        this.toast.show('Published');
        this.router.navigate(['/']);
      },
      error: (e) => {
        this.busy.set(false);
        this.toast.error(e, 'Could not publish. Check your photos and try again.');
      },
    });
  }
}