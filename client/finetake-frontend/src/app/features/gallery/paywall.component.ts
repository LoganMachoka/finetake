// paywall.component.ts
import { Component, OnDestroy, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { GalleryPhoto, PaymentView } from '../../core/models/models';
import { Toast } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { Api } from '../../core/services/post.service';

type Stage = 'form' | 'waiting' | 'success' | 'failed';
const PHONE = /^(?:\+?254|0)[17]\d{8}$/;
const POLL_MS = 3000;
const GIVE_UP_MS = 150_000;

/** Photo paywall + M-Pesa STK Push. The server owns price and status; the client only starts the push and polls. */
@Component({
  selector: 'ft-paywall',
  standalone: true,
  imports: [FormsModule, IconComponent],
  templateUrl: './paywall.component.html',
})
export class PaywallComponent implements OnDestroy {
  photo = input.required<GalleryPhoto>();
  closed = output<void>();
  unlocked = output<string>();

  private api = inject(Api);
  private toast = inject(Toast);

  stage = signal<Stage>('form');
  busy = signal(false);
  slow = signal(false);
  receipt = signal('');
  title = signal('');
  detail = signal('');
  phone = '';

  private key = crypto.randomUUID();
  private timer?: ReturnType<typeof setTimeout>;
  private startedAt = 0;
  private done = false;

  valid() {
    return PHONE.test(this.phone.replace(/[\s-]/g, ''));
  }

  close() {
    this.stage() === 'success' ? this.unlocked.emit(this.photo().id) : this.closed.emit();
  }

  ngOnDestroy() {
    this.done = true;
    clearTimeout(this.timer);
  }

  pay() {
    if (!this.valid() || this.busy()) return;
    this.busy.set(true);
    // Same idempotency key on retry of a failed network call => the server never double-charges.
    this.api.pay(this.photo().id, this.phone.replace(/[\s-]/g, ''), this.key).subscribe({
      next: (p) => {
        this.busy.set(false);
        this.handle(p);
        if (!this.isFinal(p)) {
          this.stage.set('waiting');
          this.startedAt = Date.now();
          this.poll(p.id);
        }
      },
      error: (e) => {
        this.busy.set(false);
        this.toast.error(e, 'Could not start the M-Pesa request.');
      },
    });
  }

  retry() {
    this.key = crypto.randomUUID();
    this.slow.set(false);
    this.stage.set('form');
  }

  private poll(id: string) {
    this.timer = setTimeout(() => {
      if (this.done) return;
      this.api.payment(id).subscribe({
        next: (p) => {
          this.handle(p);
          if (!this.isFinal(p)) this.next(id);
        },
        error: () => this.next(id),
      });
    }, POLL_MS);
  }

  private next(id: string) {
    if (Date.now() - this.startedAt > GIVE_UP_MS) this.slow.set(true);
    this.poll(id);
  }

  private isFinal(p: PaymentView) {
    return !['INITIATED', 'PENDING'].includes(p.status);
  }

  private handle(p: PaymentView) {
    if (p.status === 'SUCCESS') {
      this.receipt.set(p.mpesaReceipt ?? '');
      this.stage.set('success');
      this.done = true;
      return;
    }
    const copy: Record<string, [string, string]> = {
      CANCELLED: ['Payment cancelled', 'You cancelled the M-Pesa prompt. You have not been charged.'],
      EXPIRED: ['Request timed out', 'The M-Pesa prompt expired before it was completed. You can try again.'],
      FAILED: ['Payment not completed', p.message || 'M-Pesa could not complete the payment. Check your balance and try again.'],
    };
    if (copy[p.status]) {
      [this.title, this.detail].forEach((s, i) => s.set(copy[p.status][i]));
      this.stage.set('failed');
      this.done = true;
    }
  }
}