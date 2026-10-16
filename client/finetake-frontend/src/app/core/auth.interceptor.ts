import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { AuthService } from './services/auth.service';


const AUTH_URLS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];
const withToken = (req: HttpRequest<unknown>, t: string | null) => (t ? req.clone({ setHeaders: { Authorization: `Bearer ${t}` } }) : req);

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);
  const auth = inject(AuthService);
  const router = inject(Router);
  const isAuthCall = AUTH_URLS.some((u) => req.url.includes(u));
  const hadToken = !!auth.accessToken;

  return next(isAuthCall ? req : withToken(req, auth.accessToken)).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401 || isAuthCall || !hadToken) return throwError(() => err);
      return from(auth.restore()).pipe(
        switchMap((ok) => {
          if (!ok) { router.navigate(['/login'], { queryParams: { returnUrl: router.url } }); return throwError(() => err); }
          return next(withToken(req, auth.accessToken));
        }),
      );
    }),
  );
};
