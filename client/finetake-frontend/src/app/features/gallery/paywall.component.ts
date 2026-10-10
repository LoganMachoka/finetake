import { Component, OnDestroy, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../../core/api.service';
import { GalleryPhoto, PaymentView } from '../../core/models';
import { Toast } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

type Stage = 'form' | 'waiting' | 'success' | 'failed';
const PHONE = /^(?:\+?254|0)[17]\d{8}$/;
const POLL_MS = 3000;
const GIVE_UP_MS = 150_000;

/** Photo paywall + M-Pesa STK Push. The server owns price and status; the client only starts the push and polls. */
@Component({
  selector: 'ft-paywall', standalone: true, imports: [FormsModule, IconComponent],
  template: `
  <div class="fixed inset-0 z-50 flex items-end justify-center bg-ink/70 sm:items-center" (click)="close()">
    <div class="w-full max-w-md overflow-hidden rounded-t-3xl bg-white sm:rounded-3xl" role="dialog" aria-modal="true" aria-label="Unlock this photo" (click)="$event.stopPropagation()">
      <div class="relative"><img [src]="photo().thumbnailUrl" alt="Protected preview" class="h-56 w-full object-cover" />
        <button class="absolute right-3 top-3 rounded-full bg-ink/70 p-2 text-white" (click)="close()" aria-label="Close"><ft-icon name="x" [size]="18" /></button>
        @if (stage() !== 'success') { <span class="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-ink/70 px-3 py-1 text-xs font-medium text-white"><ft-icon name="lock" [size]="13" /> Protected preview</span> }
      </div>
      <div class="space-y-4 p-6">
        @switch (stage()) {
          @case ('form') {
            <div><h2 class="text-xl font-bold">Unlock this photo</h2><p class="text-sm text-mist">Pay once to get the full resolution photo in My photos.</p></div>
            <p class="font-display text-3xl font-extrabold">KES {{ photo().priceKes }}</p>
            <label class="block text-sm font-medium">M-Pesa phone number
              <input class="field mt-1" inputmode="tel" autocomplete="tel" placeholder="0712 345 678" [(ngModel)]="phone" name="phone" (keyup.enter)="pay()" /></label>
            @if (phone && !valid()) { <p class="text-xs text-red-600">Enter a valid Safaricom number, for example 0712345678.</p> }
            <button class="btn-gold w-full" [disabled]="!valid() || busy()" (click)="pay()">{{ busy() ? 'Sending request' : 'Pay KES ' + photo().priceKes + ' with M-Pesa' }}</button>
          }
          @case ('waiting') {
            <div class="text-center"><div class="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-4 border-gold border-t-transparent"></div>
              <h2 class="text-xl font-bold">Check your phone</h2>
              <p class="mt-1 text-sm text-mist">Enter your M-Pesa PIN on the prompt sent to {{ phone }}. This page updates automatically.</p></div>
            @if (slow()) { <p class="rounded-xl bg-gold-soft p-3 text-sm">Still waiting. If you completed payment, the photo will appear in My photos shortly.</p> }
          }
          @case ('success') {
            <div class="text-center"><span class="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-green-100 text-green-700"><ft-icon name="check" [size]="26" /></span>
              <h2 class="text-xl font-bold">Photo unlocked</h2>
              @if (receipt()) { <p class="text-sm text-mist">M-Pesa receipt {{ receipt() }}</p> }</div>
            <button class="btn-gold w-full" (click)="unlocked.emit(photo().id)">View full photo</button>
          }
          @case ('failed') {
            <div class="text-center"><h2 class="text-xl font-bold">{{ title() }}</h2><p class="mt-1 text-sm text-mist">{{ detail() }}</p></div>
            <button class="btn-gold w-full" (click)="retry()">Try again</button>
          }
        }
      </div>
    </div>
  </div>`,
})
export class PaywallComponent implements OnDestroy {
  photo = input.required<GalleryPhoto>();
  closed = output<void>();
  unlocked = output<string>();
  private api = inject(Api); private toast = inject(Toast);
  stage = signal<Stage>('form'); busy = signal(false); slow = signal(false); receipt = signal(''); title = signal(''); detail = signal('');
  phone = '';
  private key = crypto.randomUUID();
  private timer?: ReturnType<typeof setTimeout>;
  private startedAt = 0;
  private done = false;

  valid() { return PHONE.test(this.phone.replace(/[\s-]/g, '')); }
  close() { this.stage() === 'success' ? this.unlocked.emit(this.photo().id) : this.closed.emit(); }
  ngOnDestroy() { this.done = true; clearTimeout(this.timer); }

  pay() {
    if (!this.valid() || this.busy()) return;
    this.busy.set(true);
    // Same idempotency key on retry of a failed network call => the server never double-charges.
    this.api.pay(this.photo().id, this.phone.replace(/[\s-]/g, ''), this.key).subscribe({
      next: (p) => { this.busy.set(false); this.handle(p); if (!this.isFinal(p)) { this.stage.set('waiting'); this.startedAt = Date.now(); this.poll(p.id); } },
      error: (e) => { this.busy.set(false); this.toast.error(e, 'Could not start the M-Pesa request.'); },
    });
  }
  retry() { this.key = crypto.randomUUID(); this.slow.set(false); this.stage.set('form'); }

  private poll(id: string) {
    this.timer = setTimeout(() => {
      if (this.done) return;
      this.api.payment(id).subscribe({
        next: (p) => { this.handle(p); if (!this.isFinal(p)) this.next(id); },
        error: () => this.next(id),
      });
    }, POLL_MS);
  }
  private next(id: string) { if (Date.now() - this.startedAt > GIVE_UP_MS) this.slow.set(true); this.poll(id); }
  private isFinal(p: PaymentView) { return !['INITIATED', 'PENDING'].includes(p.status); }

  private handle(p: PaymentView) {
    if (p.status === 'SUCCESS') { this.receipt.set(p.mpesaReceipt ?? ''); this.stage.set('success'); this.done = true; return; }
    const copy: Record<string, [string, string]> = {
      CANCELLED: ['Payment cancelled', 'You cancelled the M-Pesa prompt. You have not been charged.'],
      EXPIRED: ['Request timed out', 'The M-Pesa prompt expired before it was completed. You can try again.'],
      FAILED: ['Payment not completed', p.message || 'M-Pesa could not complete the payment. Check your balance and try again.'],
    };
    if (copy[p.status]) { [this.title, this.detail].forEach((s, i) => s.set(copy[p.status][i])); this.stage.set('failed'); this.done = true; }
  }
}
