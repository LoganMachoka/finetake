import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Toast } from '../../core/services/toast.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'ft-auth', standalone: true, imports: [FormsModule, RouterLink],
  template: `
  <div class="grid min-h-screen lg:grid-cols-2">
    <section class="relative hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-end">
      <p class="font-display text-5xl font-extrabold leading-[1.05]">Every great photo<br />starts a conversation.</p>
      <p class="mt-4 max-w-md text-white/70">Discover photographers, unlock the shots you love with M-Pesa, and share your story.</p>
      <a routerLink="/" class="absolute left-12 top-10 font-display text-2xl font-extrabold">FINE<span class="text-gold">TAKE</span></a>
    </section>
    <section class="flex items-center justify-center p-6">
      <form class="w-full max-w-sm space-y-4" (ngSubmit)="submit()" #f="ngForm" novalidate>
        <a routerLink="/" class="font-display text-2xl font-extrabold lg:hidden">FINE<span class="text-gold">TAKE</span></a>
        <h1 class="text-3xl font-bold">{{ mode() === 'login' ? 'Welcome back' : 'Join Finetake' }}</h1>
        @if (mode() === 'register') {
          <label class="block text-sm font-medium">Your name<input class="field mt-1" name="displayName" [(ngModel)]="displayName" required minlength="2" maxlength="60" autocomplete="name" /></label>
          <label class="block text-sm font-medium">Handle<input class="field mt-1" name="handle" [(ngModel)]="handle" required pattern="[a-zA-Z0-9_]{3,30}" placeholder="maya_visuals" autocapitalize="none" /></label>
        }
        <label class="block text-sm font-medium">Email<input class="field mt-1" type="email" name="email" [(ngModel)]="email" required autocomplete="email" /></label>
        <label class="block text-sm font-medium">Password<input class="field mt-1" type="password" name="password" [(ngModel)]="password" required [minlength]="mode() === 'register' ? 10 : 1" [autocomplete]="mode() === 'login' ? 'current-password' : 'new-password'" />
          @if (mode() === 'register') { <span class="mt-1 block text-xs text-mist">10+ characters with upper and lower case letters and a number.</span> }
        </label>
        @if (mode() === 'register') {
          <label class="block text-sm font-medium">I am joining as
            <select class="field mt-1" name="role" [(ngModel)]="role">
              <option value="CUSTOMER">A client or member</option><option value="PHOTOGRAPHER">A photographer</option>
              <option value="EDITOR">An editor</option><option value="STUDIO">A studio</option>
            </select>
          </label>
        }
        <button class="btn-gold w-full" [disabled]="busy()">{{ busy() ? 'Please wait' : mode() === 'login' ? 'Log in' : 'Create account' }}</button>
        <p class="text-center text-sm text-mist">
          @if (mode() === 'login') { New here? <a routerLink="/register" [queryParams]="{ returnUrl: returnUrl() }" class="font-semibold text-ink underline">Create an account</a> }
          @else { Already a member? <a routerLink="/login" [queryParams]="{ returnUrl: returnUrl() }" class="font-semibold text-ink underline">Log in</a> }
        </p>
      </form>
    </section>
  </div>`,
})
export class AuthPage {
  mode = input<'login' | 'register'>('login');
  returnUrl = input<string>();
  private auth = inject(AuthService); private router = inject(Router); private toast = inject(Toast);
  busy = signal(false);
  displayName = ''; handle = ''; email = ''; password = ''; role: 'CUSTOMER' | 'PHOTOGRAPHER' | 'EDITOR' | 'STUDIO' = 'CUSTOMER';

  async submit() {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      if (this.mode() === 'login') await this.auth.login(this.email.trim().toLowerCase(), this.password);
      else await this.auth.register({ email: this.email.trim().toLowerCase(), password: this.password, handle: this.handle.trim().toLowerCase(), displayName: this.displayName.trim(), role: this.role });
      const r = this.returnUrl();
      this.router.navigateByUrl(r && r.startsWith('/') && !r.startsWith('//') ? r : '/');
    } catch (e: any) {
      console.error('Authentication failed:', {
        status: e?.status,
        message: e?.message,
        error: e?.error,
        url: e?.url,
      });
    
      const message =
        e?.error?.message ??
        (e?.status === 0
          ? 'Cannot connect to the server.'
          : e?.status === 401
            ? 'Wrong email or password.'
            : e?.status === 429
              ? 'Too many attempts. Wait a minute and try again.'
              : 'Authentication failed. Check the browser console.');
    
      this.toast.error(message);
    } finally {
      this.busy.set(false);
    }
  }
}
