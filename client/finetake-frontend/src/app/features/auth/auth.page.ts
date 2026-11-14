import { Component, inject, input, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Toast } from '../../core/services/toast.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'ft-auth',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './auth.page.html',
})
export class AuthPage {
  mode = input<'login' | 'register'>('login');
  returnUrl = input<string>();

  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(Toast);

  busy = signal(false);
  showPassword = signal(false);

  displayName = '';
  handle = '';
  email = '';
  password = '';
  role: 'CUSTOMER' | 'PHOTOGRAPHER' | 'EDITOR' | 'STUDIO' = 'CUSTOMER';

  /** Submit button label, memoised so the template stays clean. */
  submitLabel = computed(() => {
    if (this.busy()) return 'Please wait…';
    return this.mode() === 'login' ? 'Log in' : 'Create account';
  });

  togglePassword() {
    this.showPassword.update((v) => !v);
  }

  async submit() {
    if (this.busy()) return;
    this.busy.set(true);

    try {
      if (this.mode() === 'login') {
        await this.auth.login(this.email.trim().toLowerCase(), this.password);
      } else {
        await this.auth.register({
          email: this.email.trim().toLowerCase(),
          password: this.password,
          handle: this.handle.trim().toLowerCase(),
          displayName: this.displayName.trim(),
          role: this.role,
        });
      }

      const r = this.returnUrl();
      this.router.navigateByUrl(
        r && r.startsWith('/') && !r.startsWith('//') ? r : '/',
      );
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