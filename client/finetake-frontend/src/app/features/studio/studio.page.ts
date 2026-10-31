import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { GalleryRow } from '../../core/models/models';
import { Api } from '../../core/services/post.service';
import { Toast } from '../../core/services/toast.service';
import { EmptyComponent } from '../../shared/ui';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const UPLOAD_BATCH_SIZE = 5; 

@Component({
  selector: 'ft-studio',
  standalone: true,
  imports: [FormsModule, RouterLink, EmptyComponent],
  templateUrl: './studio.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StudioPage implements OnInit {
  private readonly api = inject(Api);
  private readonly toast = inject(Toast);
  private readonly destroyRef = inject(DestroyRef);

  readonly galleries = signal<GalleryRow[]>([]);
  readonly busy = signal(false);
  readonly progress = signal<Record<string, string>>({});

  // Form state as signals so OnPush + computed validity stay in sync.
  readonly title = signal('');
  readonly location = signal('');
  readonly price = signal<number | null>(150);

  readonly canCreate = computed(
    () => !this.busy() && this.title().trim().length >= 2 && !!this.price(),
  );

  readonly allowedTypes = ALLOWED_TYPES.join(',');

  ngOnInit() {
    this.refresh();
  }

  refresh() {
    this.api
      .myGalleries()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((p) => this.galleries.set(p.items));
  }

  create() {
    if (!this.canCreate()) return;
    this.busy.set(true);
    this.api
      .createGallery({
        title: this.title().trim(),
        location: this.location().trim() || undefined,
        priceKes: Number(this.price()),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.title.set('');
          this.location.set('');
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
      (f) => ALLOWED_TYPES.includes(f.type) && f.size <= MAX_FILE_BYTES,
    );
    input.value = '';
    if (!files.length) {
      this.toast.show('Choose JPEG, PNG or WebP photos under 25 MB.', 'err');
      return;
    }

    let done = 0;
    for (let i = 0; i < files.length; i += UPLOAD_BATCH_SIZE) {
      const fd = new FormData();
      files.slice(i, i + UPLOAD_BATCH_SIZE).forEach((f) => fd.append('photos', f));
      this.setProgress(g.id, `Uploading ${done}/${files.length}`);
      try {
        const r = await firstValueFrom(this.api.uploadPhotos(g.id, fd));
        done += r.uploaded;
      } catch (err) {
        this.toast.error(err, 'An upload failed. Already uploaded photos are kept.');
        break;
      }
    }

    this.setProgress(g.id, '');
    this.toast.show(`${done} photo${done === 1 ? '' : 's'} uploaded`);
    this.refresh();
  }

  toggle(g: GalleryRow) {
    this.api
      .setPublished(g.id, !g.isPublished)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.refresh(),
        error: (e) => this.toast.error(e),
      });
  }

  private setProgress(id: string, text: string) {
    this.progress.update((p) => ({ ...p, [id]: text }));
  }
}