
import {
  Component,
  DestroyRef,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { GalleryRow, Post } from '../../core/models/models';
import { Toast } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { Api } from '../../core/services/post.service';
import { AuthService } from '../../core/services/auth.service';

// Must match PostsController / FinetakeUploadType.POST_IMAGE.
const MAX_FILES = 10;
const MAX_BYTES = 10 * 1024 * 1024;
const OK = ['image/jpeg', 'image/png', 'image/webp'];

interface Preview {
  url: string;
}

@Component({
  selector: 'ft-compose',
  standalone: true,
  imports: [FormsModule, IconComponent],
  template: `
    <form
      class="card mx-auto max-w-xl space-y-4 p-5"
      (ngSubmit)="submit()"
    >
      <div class="flex items-center justify-between gap-3">
        <h1 class="text-2xl font-bold">
          {{ isEditMode() ? 'Edit post' : 'Create a post' }}
        </h1>

        @if (isEditMode()) {
          <span class="rounded-full bg-gold/10 px-3 py-1 text-xs font-medium text-gold">
            Editing
          </span>
        }
      </div>

      @if (loading()) {
        <div class="py-12 text-center text-sm text-mist">
          Loading post...
        </div>
      } @else if (loadError()) {
        <div class="rounded-xl bg-red-500/10 p-4 text-sm text-red-500">
          {{ loadError() }}
          <button
            type="button"
            class="mt-3 block font-semibold underline"
            (click)="router.navigate(['/'])"
          >
            Return to feed
          </button>
        </div>
      } @else {

        <!-- Existing photos -->
        @if (existingMedia().length) {
          <div>
            <p class="mb-2 text-sm font-medium">
              Existing photos
            </p>

            <div class="grid grid-cols-3 gap-2">
              @for (photo of existingMedia(); track photo.url) {
                <div class="relative aspect-square overflow-hidden rounded-xl bg-ink">
                  <img
                    [src]="photo.url"
                    alt="Existing post photo"
                    class="h-full w-full object-cover"
                  />
                  <span class="absolute bottom-1 left-1 rounded bg-ink/80 px-2 py-1 text-[10px] text-white">
                    Existing
                  </span>
                </div>
              }
            </div>
          </div>
        }

        <!-- New photo previews -->
        <div>
          <p class="mb-2 text-sm font-medium">
            {{ isEditMode() ? 'Add more photos' : 'Photos' }}
          </p>

          <div class="grid grid-cols-3 gap-2">
            @for (p of previews(); track p.url; let i = $index) {
              <div class="relative aspect-square overflow-hidden rounded-xl bg-ink">
                <img
                  [src]="p.url"
                  alt="New photo preview"
                  class="h-full w-full object-cover"
                />

                <button
                  type="button"
                  class="absolute right-1.5 top-1.5 rounded-full bg-ink/80 p-1 text-white"
                  [disabled]="busy()"
                  (click)="remove(i)"
                  aria-label="Remove photo"
                >
                  <ft-icon name="x" [size]="14" />
                </button>
              </div>
            }

            @if (totalPhotos() < maxFiles) {
              <label
                class="grid aspect-square cursor-pointer place-items-center rounded-xl border-2 border-dashed border-ink/20 text-center text-xs text-mist hover:border-gold"
              >
                <span>
                  <ft-icon name="plus" [size]="24" />
                  <span class="block">Add photos</span>
                </span>

                <input
                  type="file"
                  class="sr-only"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  [disabled]="busy()"
                  (change)="pick($event)"
                />
              </label>
            }
          </div>

          <p class="mt-2 text-xs text-mist">
            {{ totalPhotos() }}/{{ maxFiles }} photos · JPEG, PNG or WebP · up to 10 MB each
          </p>
        </div>

        <!-- Caption -->
        <label class="block text-sm font-medium">
          Caption

          <textarea
            class="field mt-1 min-h-28"
            name="caption"
            [(ngModel)]="caption"
            maxlength="2200"
            required
            placeholder="Tell the story behind these photos"
          ></textarea>

          <span class="mt-1 block text-right text-xs text-mist">
            {{ caption.length }}/2200
          </span>
        </label>

        <!-- Location -->
        <label class="block text-sm font-medium">
          Location (optional)

          <input
            class="field mt-1"
            name="location"
            [(ngModel)]="location"
            maxlength="120"
            placeholder="Where were these photos taken?"
          />
        </label>

        <!-- Gallery: only used when creating -->
        @if (!isEditMode() && auth.isCreator() && galleries().length) {
          <label class="block text-sm font-medium">
            Link a gallery (optional)

            <select
              class="field mt-1"
              name="gallery"
              [(ngModel)]="galleryId"
            >
              <option value="">No gallery</option>

              @for (g of galleries(); track g.id) {
                <option [value]="g.id">
                  {{ g.title }}
                </option>
              }
            </select>
          </label>
        }

        @if (!isEditMode() && auth.isCreator() && !galleries().length) {
          <p class="text-xs text-mist">
            Publish a gallery in your studio to link it to posts.
          </p>
        }

        <!-- Actions -->
        <div class="space-y-3 pt-2">
          <button
            type="submit"
            class="btn-gold w-full"
            [disabled]="!canSubmit()"
          >
            @if (busy()) {
              {{ isEditMode() ? 'Saving changes...' : 'Publishing...' }}
            } @else {
              {{ isEditMode() ? 'Save changes' : 'Publish' }}
            }
          </button>

          @if (isEditMode()) {
            <button
              type="button"
              class="w-full rounded-xl border border-red-500/30 px-4 py-3 text-sm font-semibold text-red-500 transition hover:bg-red-500/10 disabled:opacity-50"
              [disabled]="busy()"
              (click)="deletePost()"
            >
              <span class="inline-flex items-center justify-center gap-2">
                <ft-icon name="trash-2" [size]="16" />
                Delete post
              </span>
            </button>
          }

          <button
            type="button"
            class="w-full rounded-xl px-4 py-2 text-sm text-mist hover:text-white"
            [disabled]="busy()"
            (click)="cancel()"
          >
            Cancel
          </button>
        </div>
      }
    </form>
  `,
})
export class ComposePage implements OnDestroy {
  readonly auth = inject(AuthService);

  private readonly api = inject(Api);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  readonly router = inject(Router);
  private readonly toast = inject(Toast);

  readonly maxFiles = MAX_FILES;

  private readonly postId = this.route.snapshot.paramMap.get('id');

  readonly isEditMode = signal(!!this.postId);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly busy = signal(false);

  readonly galleries = signal<GalleryRow[]>([]);
  readonly existingMedia = signal<Preview[]>([]);
  readonly previews = signal<Preview[]>([]);

  files: File[] = [];

  caption = '';
  location = '';
  galleryId = '';

  readonly totalPhotos = () =>
    this.existingMedia().length + this.files.length;

  constructor() {
    if (this.isEditMode() && this.postId) {
      this.loadPost(this.postId);
    } else {
      this.loadGalleries();
    }
  }

  ngOnDestroy(): void {
    this.revokePreviews();
  }

  private loadGalleries(): void {
    if (!this.auth.isCreator()) return;

    this.api
      .myGalleries()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.galleries.set(
            p.items.filter((g: GalleryRow) => g.isPublished),
          );
        },
        error: (e) => {
          this.toast.error(e, 'Could not load your galleries.');
        },
      });
  }

  private loadPost(id: string): void {
    this.loading.set(true);

    this.api
      .getPost(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (post: Post) => {
          this.caption = post.caption ?? '';
          this.location = post.location ?? '';

          this.existingMedia.set(
            (post.media ?? []).map((media) => ({
              url: media.url,
            })),
          );

          this.loading.set(false);
        },
        error: (e) => {
          this.loading.set(false);
          this.loadError.set(
            'Could not load this post. It may have been deleted or you may not have access.',
          );
          this.toast.error(e, 'Could not load post.');
        },
      });
  }

  canSubmit(): boolean {
    if (this.busy() || this.loading() || !!this.loadError()) {
      return false;
    }

    if (!this.caption.trim()) {
      return false;
    }

    // Creating requires at least one photo.
    if (!this.isEditMode() && this.files.length === 0) {
      return false;
    }

    return true;
  }

  pick(event: Event): void {
    const input = event.target as HTMLInputElement;

    for (const file of Array.from(input.files ?? [])) {
      if (this.totalPhotos() >= MAX_FILES) {
        this.toast.show(
          `You can have a maximum of ${MAX_FILES} photos per post.`,
          'err',
        );
        break;
      }

      if (!OK.includes(file.type)) {
        this.toast.show(
          `${file.name}: use JPEG, PNG or WebP.`,
          'err',
        );
        continue;
      }

      if (file.size > MAX_BYTES) {
        this.toast.show(
          `${file.name} is larger than 10 MB.`,
          'err',
        );
        continue;
      }

      const duplicate = this.files.some(
        (f) =>
          f.name === file.name &&
          f.size === file.size &&
          f.lastModified === file.lastModified,
      );

      if (duplicate) continue;

      this.files.push(file);

      this.previews.update((items) => [
        ...items,
        { url: URL.createObjectURL(file) },
      ]);
    }

    // Allow the same file to be selected again after removal.
    input.value = '';
  }

  remove(index: number): void {
    const preview = this.previews()[index];

    if (!preview) return;

    URL.revokeObjectURL(preview.url);

    this.files.splice(index, 1);

    this.previews.update((items) =>
      items.filter((_, i) => i !== index),
    );
  }

  submit(): void {
    if (!this.canSubmit()) return;

    const fd = new FormData();

    fd.set('caption', this.caption.trim());

    if (this.location.trim()) {
      fd.set('location', this.location.trim());
    }

    this.files.forEach((file) => {
      fd.append('media', file);
    });

    this.busy.set(true);

    if (this.isEditMode() && this.postId) {
      this.update(fd);
    } else {
      this.publish(fd);
    }
  }

  private publish(fd: FormData): void {
    const role = this.auth.user()?.role;

    if (this.galleryId) {
      fd.set('galleryId', this.galleryId);
      fd.set('cta', 'VIEW_GALLERY');
    } else if (role === 'PHOTOGRAPHER') {
      fd.set('cta', 'BOOK_PHOTOGRAPHER');
    } else if (role === 'EDITOR') {
      fd.set('cta', 'HIRE_EDITOR');
    }

    this.api
      .createPost(fd)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.toast.show('Published');
          this.router.navigate(['/']);
        },
        error: (e) => {
          this.busy.set(false);
          this.toast.error(
            e,
            "We couldn't publish your post. Please try again.",
          );
        },
      });
  }

  private update(fd: FormData): void {
    this.api
      .updatePost(this.postId!, fd)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.toast.show('Post updated successfully.');
          this.router.navigate(['/']);
        },
        error: (e) => {
          this.busy.set(false);
          this.toast.error(
            e,
            "We couldn't save your changes. Please try again.",
          );
        },
      });
  }

  deletePost(): void {
    if (!this.postId || this.busy()) return;

    const confirmed = window.confirm(
      'Are you sure you want to delete this post? This action cannot be undone.',
    );

    if (!confirmed) return;

    this.busy.set(true);

    this.api
      .deletePost(this.postId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.toast.show('Post deleted successfully.');
          this.router.navigate(['/']);
        },
        error: (e) => {
          this.busy.set(false);
          this.toast.error(e, 'Could not delete post.');
        },
      });
  }

  cancel(): void {
    this.router.navigate(['/']);
  }

  private revokePreviews(): void {
    this.previews().forEach((p) => URL.revokeObjectURL(p.url));
  }
}
