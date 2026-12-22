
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

import {
  GalleryCustomer,
  GalleryRow,
  GalleryVisibility,
} from '../../core/models/models';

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

  // Gallery form
  readonly title = signal('');
  readonly location = signal('');
  readonly price = signal<number | null>(150);
  readonly visibility = signal<GalleryVisibility>('PUBLIC');

  // Customer selection
  readonly customerQuery = signal('');
  readonly customerResults = signal<GalleryCustomer[]>([]);
  readonly selectedCustomers = signal<GalleryCustomer[]>([]);
  readonly searchingCustomers = signal(false);

  readonly isPrivate = computed(
    () => this.visibility() === 'PRIVATE',
  );

  readonly canCreate = computed(() => {
    const validDetails =
      !this.busy() &&
      this.title().trim().length >= 2 &&
      this.price() !== null &&
      Number(this.price()) >= 10 &&
      Number(this.price()) <= 100000;

    const validAccess =
      this.visibility() === 'PUBLIC' ||
      this.selectedCustomers().length > 0;

    return validDetails && validAccess;
  });

  readonly allowedTypes = ALLOWED_TYPES.join(',');

  ngOnInit() {
    this.refresh();
  }

  refresh() {
    this.api
      .myGalleries()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => this.galleries.set(p.items),
        error: (e) => this.toast.error(e),
      });
  }

  // ---- Customer search and selection ----

  searchCustomers() {
    const q = this.customerQuery().trim();

    if (q.length < 2) {
      this.customerResults.set([]);
      return;
    }

    this.searchingCustomers.set(true);

    this.api
      .searchGalleryCustomers(q)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.customerResults.set(
            response.items.filter(
              (customer) =>
                !this.selectedCustomers().some(
                  (selected) => selected.id === customer.id,
                ),
            ),
          );
          this.searchingCustomers.set(false);
        },
        error: (e) => {
          this.searchingCustomers.set(false);
          this.toast.error(e);
        },
      });
  }

  selectCustomer(customer: GalleryCustomer) {
    const alreadySelected = this.selectedCustomers().some(
      (c) => c.id === customer.id,
    );

    if (alreadySelected) return;

    this.selectedCustomers.update((customers) => [
      ...customers,
      customer,
    ]);

    this.customerResults.update((customers) =>
      customers.filter((c) => c.id !== customer.id),
    );
  }

  removeCustomer(customerId: string) {
    this.selectedCustomers.update((customers) =>
      customers.filter((c) => c.id !== customerId),
    );
  }

  changeVisibility(value: GalleryVisibility) {
    this.visibility.set(value);
  }

  // ---- Create gallery ----

  create() {
    if (!this.canCreate()) return;

    this.busy.set(true);

    this.api
      .createGallery({
        title: this.title().trim(),
        location: this.location().trim() || undefined,
        priceKes: Number(this.price()),
        visibility: this.visibility(),
        accessUserIds: this.selectedCustomers().map(
          (customer) => customer.id,
        ),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.title.set('');
          this.location.set('');
          this.price.set(150);
          this.visibility.set('PUBLIC');
          this.customerQuery.set('');
          this.customerResults.set([]);
          this.selectedCustomers.set([]);

          this.busy.set(false);

          this.toast.show('Gallery created successfully');
          this.refresh();
        },
        error: (e) => {
          this.busy.set(false);
          this.toast.error(e);
        },
      });
  }

  // ---- Upload photos ----

  async upload(g: GalleryRow, e: Event) {
    const input = e.target as HTMLInputElement;

    const files = Array.from(input.files ?? []).filter(
      (f) =>
        ALLOWED_TYPES.includes(f.type) &&
        f.size <= MAX_FILE_BYTES,
    );

    input.value = '';

    if (!files.length) {
      this.toast.show(
        'Choose JPEG, PNG or WebP photos under 25 MB.',
        'err',
      );
      return;
    }

    let done = 0;

    for (let i = 0; i < files.length; i += UPLOAD_BATCH_SIZE) {
      const fd = new FormData();

      files
        .slice(i, i + UPLOAD_BATCH_SIZE)
        .forEach((f) => fd.append('photos', f));

      this.setProgress(g.id, `Uploading ${done}/${files.length}`);

      try {
        const r = await firstValueFrom(
          this.api.uploadPhotos(g.id, fd),
        );

        done += r.uploaded;
      } catch (err) {
        this.toast.error(
          err,
          'An upload failed. Already uploaded photos are kept.',
        );
        break;
      }
    }

    this.setProgress(g.id, '');

    this.toast.show(
      `${done} photo${done === 1 ? '' : 's'} uploaded`,
    );

    this.refresh();
  }

  // ---- Publish / unpublish ----

  toggle(g: GalleryRow) {
    this.api
      .setPublished(g.id, !g.isPublished)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.toast.show(
            g.isPublished
              ? 'Gallery unpublished'
              : 'Gallery published',
          );
          this.refresh();
        },
        error: (e) => this.toast.error(e),
      });
  }

  private setProgress(id: string, text: string) {
    this.progress.update((p) => ({
      ...p,
      [id]: text,
    }));
  }
}
