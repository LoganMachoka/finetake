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
  if (!request.url.includes('/api/')) {
    return next(request);
  }

  const auth = inject(AuthService);
  const router = inject(Router);

  // Auth endpoints must not carry a bearer token and must not be retried.
  if (isAuthRequest(request.url)) {
    return next(request.clone({ withCredentials: true }));
  }

  // If we don't have a token yet, try a one-shot restore BEFORE dispatching,
  // so protected requests never go out naked and then 401.
  const dispatch$ = auth.accessToken
    ? next(withToken(request, auth.accessToken))
    : from(auth.restore()).pipe(
        switchMap(() => next(withToken(request, auth.accessToken))),
      );

  return dispatch$.pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status !== 401) {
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

          const retry = withToken(request, token).clone({
            setHeaders: { 'X-Auth-Retry': 'true' },
          });

          return next(retry).pipe(
            catchError((retryError: HttpErrorResponse) => {
              if (retryError.status === 401) {
                void router.navigate(['/login'], {
                  queryParams: { returnUrl: router.url },
                });
              }
              return throwError(() => retryError);
            }),
          );
        }),
      );
    }),
  );
};