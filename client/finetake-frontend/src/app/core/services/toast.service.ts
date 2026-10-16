import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class Toast {
  readonly msg = signal<{ text: string; kind: 'ok' | 'err' } | null>(null);
  private t?: ReturnType<typeof setTimeout>;
  show(text: string, kind: 'ok' | 'err' = 'ok') {
    this.msg.set({ text, kind });
    clearTimeout(this.t);
    this.t = setTimeout(() => this.msg.set(null), 3500);
  }
  error(e: any, fallback = 'Something went wrong. Try again.') {
    const m = e?.error?.message;
    this.show(Array.isArray(m) ? m[0] : typeof m === 'string' ? m : fallback, 'err');
  }
}
