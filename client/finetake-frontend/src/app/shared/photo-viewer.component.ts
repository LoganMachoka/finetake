import { Component, OnDestroy, OnInit, inject, input, output, signal } from '@angular/core';

import { Toast } from '../core/services/toast.service';
import { IconComponent } from './icon.component';
import { Api } from '../core/services/post.service';

/** Fetches the private original with the bearer token (an <img src> could not send it) and shows it via an object URL. */
@Component({
  selector: 'ft-photo-viewer', standalone: true, imports: [IconComponent],
  template: `
  <div class="fixed inset-0 z-50 flex flex-col bg-ink/95" role="dialog" aria-modal="true" aria-label="Your photo" (click)="closed.emit()">
    <div class="flex items-center justify-end gap-2 p-4" (click)="$event.stopPropagation()">
      <button class="btn-gold" [disabled]="!url()" (click)="download()"><ft-icon name="download" [size]="18" /> Download</button>
      <button class="rounded-xl bg-white/10 p-2.5 text-white hover:bg-white/20" (click)="closed.emit()" aria-label="Close"><ft-icon name="x" /></button>
    </div>
    <div class="flex min-h-0 flex-1 items-center justify-center p-4 pt-0">
      @if (url(); as u) { <img [src]="u" alt="Full resolution photo" class="max-h-full max-w-full rounded-lg object-contain" (click)="$event.stopPropagation()" /> }
      @else if (failed()) { <p class="text-white">Could not load this photo.</p> }
      @else { <p class="animate-pulse text-white/70">Loading full resolution…</p> }
    </div>
  </div>`,
})
export class PhotoViewerComponent implements OnInit, OnDestroy {
  photoId = input.required<string>();
  closed = output<void>();
  private api = inject(Api); private toast = inject(Toast);
  url = signal<string | null>(null); failed = signal(false);

  ngOnInit() {
    this.api.originalBlob(this.photoId()).subscribe({ next: (b) => this.url.set(URL.createObjectURL(b)), error: (e) => { this.failed.set(true); this.toast.error(e); } });
  }
  ngOnDestroy() { const u = this.url(); if (u) URL.revokeObjectURL(u); }
  download() {
    const a = document.createElement('a');
    a.href = this.url()!; a.download = `finetake-${this.photoId()}.jpg`; a.click();
  }
}
