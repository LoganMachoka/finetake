import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SessionUser } from '../models/models';
import { environment } from '../../../environments/environment';

const B = environment.apiBaseUrl.replace(/\/+$/, '');

interface AuthResponse {
  accessToken: string;
  user: SessionUser;
}

export interface RegisterInput {
  email: string;
  password: string;
  handle: string;
  displayName: string;
  role: 'CUSTOMER' | 'PHOTOGRAPHER' | 'EDITOR' | 'STUDIO';
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  private readonly token = signal<string | null>(null);
  readonly user = signal<SessionUser | null>(null);

  private inflight: Promise<boolean> | null = null;

  readonly isAuthed = computed(() => !!this.token() && !!this.user());
  readonly isCreator = computed(() =>
    ['PHOTOGRAPHER', 'STUDIO'].includes(this.user()?.role ?? ''),
  );

  get accessToken(): string | null {
    return this.token();
  }

  private apply(response: AuthResponse): void {
    this.token.set(response.accessToken);
    this.user.set(response.user);
  }

  async login(email: string, password: string): Promise<void> {
    const response = await firstValueFrom(
      this.http.post<AuthResponse>(
        `${B}/auth/login`,
        { email, password },
        { withCredentials: true },
      ),
    );

    this.apply(response);
  }

  async register(input: RegisterInput): Promise<void> {
    const response = await firstValueFrom(
      this.http.post<AuthResponse>(
        `${B}/auth/register`,
        input,
        { withCredentials: true },
      ),
    );

    this.apply(response);
  }

  restore(): Promise<boolean> {
    if (this.inflight) {
      return this.inflight;
    }

    this.inflight = firstValueFrom(
      this.http.post<AuthResponse>(
        `${B}/auth/refresh`,
        {},
        { withCredentials: true },
      ),
    )
      .then((response) => {
        if (!response?.accessToken || !response?.user) {
          this.clear();
          return false;
        }

        this.apply(response);
        return true;
      })
      .catch(() => {
        this.clear();
        return false;
      })
      .finally(() => {
        this.inflight = null;
      });

    return this.inflight;
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(
        this.http.post(`${B}/auth/logout`, {}, { withCredentials: true }),
      );
    } catch {
      // Clear the local session even if the server request fails.
    } finally {
      this.clear();
    }
  }

  clear(): void {
    this.token.set(null);
    this.user.set(null);
  }
}