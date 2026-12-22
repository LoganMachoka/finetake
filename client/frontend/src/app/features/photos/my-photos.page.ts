// my-photos.component.ts
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { MyPhoto } from '../../core/models/models';
import { IconComponent } from '../../shared/icon.component';
import { PhotoViewerComponent } from '../../shared/photo-viewer.component';
import { EmptyComponent, InViewDirective } from '../../shared/ui';
import { Api } from '../../core/services/post.service';

@Component({
  selector: 'ft-my-photos',
  standalone: true,
  imports: [RouterLink, PhotoViewerComponent, EmptyComponent, InViewDirective, IconComponent],
  templateUrl: './my-photos.component.html',
})
export class MyPhotosPage implements OnInit {
  private api = inject(Api);
  items = signal<MyPhoto[]>([]);
  cursor = signal<string | null>(null);
  loading = signal(false);
  viewing = signal<string | null>(null);

  ngOnInit() {
    this.load(true);
  }

  load(first = false) {
    if (this.loading() || (!first && !this.cursor())) return;
    this.loading.set(true);
    this.api.myPhotos(first ? null : this.cursor()).subscribe({
      next: (p) => {
        this.items.update((l) => [...l, ...p.items]);
        this.cursor.set(p.nextCursor);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}