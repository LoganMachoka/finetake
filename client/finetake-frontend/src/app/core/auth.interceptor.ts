
import {
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpRequest,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { AuthService } from './services/auth.service';

const AUTH_URLS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
];

function isAuthRequest(url: string): boolean {
  return AUTH_URLS.some((path) => url.includes(path));
}

function withToken(
  request: HttpRequest<unknown>,
  token: string | null,
): HttpRequest<unknown> {
  let updated = request.clone({ withCredentials: true });

  if (token) {
    updated = updated.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    });
  }

  return updated;
}

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  // Supports relative and absolute API URLs.
  if (!request.url.includes('/api/')) {
    return next(request);
  }

  const auth = inject(AuthService);
  const router = inject(Router);
  const authCall = isAuthRequest(request.url);

  const outgoing = authCall
    ? request.clone({ withCredentials: true })
    : withToken(request, auth.accessToken);

  return next(outgoing).pipe(
    catchError((error: HttpErrorResponse) => {
      if (
        error.status !== 401 ||
        authCall ||
        request.headers.has('X-Auth-Retry')
      ) {
        return throwError(() => error);
      }

      return from(auth.restore()).pipe(
        switchMap((restored) => {
          const token = auth.accessToken;

          if (!restored || !token) {
            void router.navigate(['/login'], {
              queryParams: { returnUrl: router.url },
            });

            return throwError(() => error);
          }

          const retryRequest = withToken(request, token).clone({
            setHeaders: { 'X-Auth-Retry': 'true' },
          });

          return next(retryRequest);
        }),
      );
    }),
  );
};
