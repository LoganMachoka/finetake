import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SessionUser } from '../models/models';

interface AuthResponse { accessToken: string; user: SessionUser }
export interface RegisterInput { email: string; password: string; handle: string; displayName: string; role: 'CUSTOMER' | 'PHOTOGRAPHER' | 'EDITOR' | 'STUDIO' }

/**
 * The access token lives ONLY in memory (never localStorage), so XSS cannot exfiltrate a long-lived credential.
 * The session survives reloads through the httpOnly refresh cookie (see restore()).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private token: string | null = null;
  private inflight: Promise<boolean> | null = null;

  readonly user = signal<SessionUser | null>(null);
  readonly isAuthed = computed(() => !!this.user());
  readonly isCreator = computed(() => ['PHOTOGRAPHER', 'STUDIO'].includes(this.user()?.role ?? ''));

  get accessToken() { return this.token; }

  private apply(r: AuthResponse) { this.token = r.accessToken; this.user.set(r.user); }

  async login(email: string, password: string) { this.apply(await firstValueFrom(this.http.post<AuthResponse>('/api/v1/auth/login', { email, password }))); }
  async register(input: RegisterInput) { this.apply(await firstValueFrom(this.http.post<AuthResponse>('/api/v1/auth/register', input))); }

  /** Called once at startup and by the interceptor on 401. Concurrent callers share one request (refresh tokens rotate). */
  restore(): Promise<boolean> {
    return (this.inflight ??= firstValueFrom(this.http.post<AuthResponse>('/api/v1/auth/refresh', {}))
      .then((r) => { this.apply(r); return true; })
      .catch(() => { this.clear(); return false; })
      .finally(() => { this.inflight = null; }));
  }

  async logout() {
    await firstValueFrom(this.http.post('/api/v1/auth/logout', {})).catch(() => undefined);
    this.clear();
  }
  clear() { this.token = null; this.user.set(null); }
}
