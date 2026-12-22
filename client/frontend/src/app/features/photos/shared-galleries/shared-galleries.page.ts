
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { GalleryRow } from '../../../core/models/models';
import { Api } from '../../../core/services/post.service';
import { IconComponent } from '../../../shared/icon.component';
import { EmptyComponent, InViewDirective } from '../../../shared/ui';

@Component({
  selector: 'ft-shared-galleries',
  standalone: true,
  imports: [RouterLink, EmptyComponent, InViewDirective, IconComponent],
  templateUrl: './shared-galleries.page.html',
})
export class SharedGalleriesPage implements OnInit {
  private api = inject(Api);

  items = signal<GalleryRow[]>([]);
  cursor = signal<string | null>(null);
  loading = signal(false);
  error = signal(false);

  ngOnInit() {
    this.load(true);
  }

  load(first = false) {
    if (this.loading() || (!first && !this.cursor())) return;

    this.loading.set(true);
    this.error.set(false);

    this.api.sharedGalleries(first ? undefined : this.cursor() ?? undefined).subscribe({
      next: (p) => {
        this.items.update((current) =>
          first ? p.items : [...current, ...p.items]
        );

        this.cursor.set(p.nextCursor);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set(true);
      },
    });
  }

  retry() {
    if (!this.items().length) {
      this.load(true);
    } else {
      this.load();
    }
  }
}
