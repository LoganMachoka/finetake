import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    OnDestroy,
    OnInit,
    inject,
    input,
    output,
  } from '@angular/core';
  import { IconComponent } from '../icon.component';
  
  @Component({
    selector: 'ft-image-preview',
    standalone: true,
    imports: [IconComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
      <div
        class="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
        (click)="close.emit()"
        role="dialog"
        aria-modal="true"
        aria-label="Image preview"
      >
        <button
          type="button"
          class="absolute right-4 top-4 z-10 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          (click)="close.emit()"
          aria-label="Close preview"
        >
          <ft-icon name="close" [size]="20" />
        </button>
  
        <img
          [src]="src()"
          [alt]="alt()"
          class="max-h-[92vh] max-w-[92vw] rounded-lg object-contain shadow-2xl"
          (click)="$event.stopPropagation()"
        />
      </div>
    `,
  })
  export class ImagePreviewComponent implements OnInit, OnDestroy {
    readonly src = input.required<string>();
    readonly alt = input('');
    readonly close = output<void>();
  
    private host = inject(ElementRef<HTMLElement>);
    private prevOverflow = '';
  
    ngOnInit() {
      this.prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      document.addEventListener('keydown', this.onKey);
    }
  
    ngOnDestroy() {
      document.body.style.overflow = this.prevOverflow;
      document.removeEventListener('keydown', this.onKey);
    }
  
    private onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') this.close.emit();
    };
  }