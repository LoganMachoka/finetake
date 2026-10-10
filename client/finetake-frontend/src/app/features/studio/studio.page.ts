import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api.service';
import { GalleryRow } from '../../core/models';
import { Toast } from '../../core/toast.service';
import { EmptyComponent } from '../../shared/ui';

@Component({
  selector: 'ft-studio', standalone: true, imports: [FormsModule, RouterLink, EmptyComponent],
  template: `
  <div class="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[360px_1fr]">
    <form class="card h-fit space-y-3 p-5" (submit)="$event.preventDefault(); create()">
      <h1 class="text-xl font-bold">New gallery</h1>
      <label class="block text-sm font-medium">Title<input class="field mt-1" name="t" [(ngModel)]="title" required minlength="2" maxlength="120" placeholder="Graduation day, Chuka University" /></label>
      <label class="block text-sm font-medium">Location<input class="field mt-1" name="l" [(ngModel)]="location" maxlength="120" /></label>
      <label class="block text-sm font-medium">Price per photo (KES)<input class="field mt-1" type="number" name="p" [(ngModel)]="price" min="10" max="100000" required /></label>
      <button class="btn-gold w-full" [disabled]="busy() || title.trim().length < 2 || !price">Create gallery</button>
    </form>

    <section class="space-y-3">
      <h2 class="text-xl font-bold">Your galleries</h2>
      @for (g of galleries(); track g.id) {
        <article class="card flex flex-wrap items-center gap-3 p-4">
          <div class="min-w-0 flex-1"><a [routerLink]="['/gallery', g.id]" class="font-display text-lg font-bold hover:underline">{{ g.title }}</a>
            <p class="text-sm text-mist">{{ g._count.photos }} photos, KES {{ g.priceKes }} each, {{ g.isPublished ? 'Published' : 'Draft' }}</p>
            @if (progress()[g.id]) { <p class="text-xs text-gold-dark">{{ progress()[g.id] }}</p> }</div>
          <label class="btn-ghost cursor-pointer">Upload photos<input type="file" class="sr-only" multiple accept="image/jpeg,image/png,image/webp" (change)="upload(g, $event)" /></label>
          <button class="btn-dark" (click)="toggle(g)" [disabled]="!g.isPublished && !g._count.photos">{{ g.isPublished ? 'Unpublish' : 'Publish' }}</button>
        </article>
      } @empty { <div class="card"><ft-empty title="No galleries yet" hint="Create a gallery, upload event photos, then publish it so clients can unlock them." /></div> }
    </section>
  </div>`,
})
export class StudioPage implements OnInit {
  private api = inject(Api); private toast = inject(Toast);
  galleries = signal<GalleryRow[]>([]); busy = signal(false); progress = signal<Record<string, string>>({});
  title = ''; location = ''; price = 150;

  ngOnInit() { this.refresh(); }
  refresh() { this.api.myGalleries().subscribe((p) => this.galleries.set(p.items)); }

  create() {
    this.busy.set(true);
    this.api.createGallery({ title: this.title.trim(), location: this.location.trim() || undefined, priceKes: Number(this.price) }).subscribe({
      next: () => { this.title = ''; this.location = ''; this.busy.set(false); this.toast.show('Gallery created'); this.refresh(); },
      error: (e) => { this.busy.set(false); this.toast.error(e); },
    });
  }
  async upload(g: GalleryRow, e: Event) {
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []).filter((f) => ['image/jpeg', 'image/png', 'image/webp'].includes(f.type) && f.size <= 25 * 1024 * 1024);
    input.value = '';
    if (!files.length) { this.toast.show('Choose JPEG, PNG or WebP photos under 25 MB.', 'err'); return; }
    let done = 0;
    for (let i = 0; i < files.length; i += 5) { // small batches stay under server limits and show progress
      const fd = new FormData(); files.slice(i, i + 5).forEach((f) => fd.append('photos', f));
      this.progress.update((p) => ({ ...p, [g.id]: `Uploading ${done}/${files.length}` }));
      try { await new Promise<void>((res, rej) => this.api.uploadPhotos(g.id, fd).subscribe({ next: (r) => { done += r.uploaded; res(); }, error: rej })); }
      catch (err) { this.toast.error(err, 'An upload failed. Already uploaded photos are kept.'); break; }
    }
    this.progress.update((p) => ({ ...p, [g.id]: '' }));
    this.toast.show(`${done} photo${done === 1 ? '' : 's'} uploaded`); this.refresh();
  }
  toggle(g: GalleryRow) {
    this.api.setPublished(g.id, !g.isPublished).subscribe({ next: () => this.refresh(), error: (e) => this.toast.error(e) });
  }
}
