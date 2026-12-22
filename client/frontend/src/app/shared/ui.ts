import { Component, Directive, ElementRef, OnDestroy, OnInit, Pipe, PipeTransform, inject, input, output } from '@angular/core';
import { IconComponent } from './icon.component';

@Pipe({ name: 'timeAgo', standalone: true })
export class TimeAgoPipe implements PipeTransform {
  transform(iso: string): string {
    const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (s < 60) return 'just now';
    const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24); if (d < 7) return `${d}d ago`;
    return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
}

/** Fires when the element scrolls into view (infinite scroll sentinel). */
@Directive({ selector: '[ftInView]', standalone: true })
export class InViewDirective implements OnInit, OnDestroy {
  readonly ftInView = output<void>();
  private io?: IntersectionObserver;
  private el = inject(ElementRef<HTMLElement>);
  ngOnInit() {
    this.io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && this.ftInView.emit(), { rootMargin: '600px' });
    this.io.observe(this.el.nativeElement);
  }
  ngOnDestroy() { this.io?.disconnect(); }
}

@Component({
  selector: 'ft-avatar', standalone: true,
  template: `
    @if (src()) { <img [src]="src()" alt="" class="h-full w-full rounded-full object-cover" /> }
    @else { <span class="grid h-full w-full place-items-center rounded-full bg-ink-3 font-display text-sm font-semibold text-gold">{{ (name() || '?').charAt(0).toUpperCase() }}</span> }`,
  host: { class: 'block shrink-0', '[style.width.px]': 'size()', '[style.height.px]': 'size()' },
})
export class AvatarComponent { src = input<string | null>(null); name = input(''); size = input(40); }

@Component({
  selector: 'ft-verified', standalone: true, imports: [IconComponent],
  template: `<span class="inline-grid h-4 w-4 place-items-center rounded-full bg-gold text-ink" title="Verified creator"><ft-icon name="check" [size]="11" /></span>`,
})
export class VerifiedComponent {}

@Component({
  selector: 'ft-empty', standalone: true,
  template: `<div class="px-6 py-14 text-center"><p class="font-display text-lg font-semibold">{{ title() }}</p><p class="mx-auto mt-1 max-w-sm text-sm text-mist">{{ hint() }}</p><ng-content /></div>`,
})
export class EmptyComponent { title = input.required<string>(); hint = input(''); }
