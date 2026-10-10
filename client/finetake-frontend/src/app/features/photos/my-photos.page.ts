import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { MyPhoto } from '../../core/models';
import { IconComponent } from '../../shared/icon.component';
import { PhotoViewerComponent } from '../../shared/photo-viewer.component';
import { EmptyComponent, InViewDirective } from '../../shared/ui';

@Component({
  selector: 'ft-my-photos', standalone: true, imports: [RouterLink, PhotoViewerComponent, EmptyComponent, InViewDirective, IconComponent],
  template: `
  <div class="mx-auto max-w-5xl">
    <h1 class="text-2xl font-bold">My photos</h1>
    <p class="mt-1 inline-flex items-center gap-2 text-sm text-mist"><ft-icon name="lock" [size]="14" /> Purchased photos are private. Nothing is shared unless you choose to post it.</p>
    <ul class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      @for (p of items(); track p.id) {
        <li><button class="group relative block aspect-square w-full overflow-hidden rounded-xl bg-ink" (click)="viewing.set(p.photoId)" [attr.aria-label]="'Open photo from ' + p.gallery.title">
          <img [src]="p.thumbnailUrl" alt="" loading="lazy" class="h-full w-full object-cover" />
          <span class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/90 to-transparent p-2 text-left text-xs text-white"><span class="block truncate font-semibold">{{ p.gallery.title }}</span><span class="block truncate text-white/70">{{ p.photographer.displayName }}</span></span>
        </button></li>
      }
    </ul>
    @if (!loading() && !items().length) { <div class="card mt-4"><ft-empty title="No purchased photos yet" hint="Unlock a photo from any gallery and it will be waiting here."><a routerLink="/discover" class="btn-gold mt-4">Find a photographer</a></ft-empty></div> }
    @if (cursor()) { <div (ftInView)="load()"></div> }
  </div>
  @if (viewing(); as id) { <ft-photo-viewer [photoId]="id" (closed)="viewing.set(null)" /> }`,
})
export class MyPhotosPage implements OnInit {
  private api = inject(Api);
  items = signal<MyPhoto[]>([]); cursor = signal<string | null>(null); loading = signal(false); viewing = signal<string | null>(null);
  ngOnInit() { this.load(true); }
  load(first = false) {
    if (this.loading() || (!first && !this.cursor())) return;
    this.loading.set(true);
    this.api.myPhotos(first ? null : this.cursor()).subscribe({ next: (p) => { this.items.update((l) => [...l, ...p.items]); this.cursor.set(p.nextCursor); this.loading.set(false); }, error: () => this.loading.set(false) });
  }
}
