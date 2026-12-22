import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './services/auth.service';


export const authGuard: CanActivateFn = (_r, state) => {
  const auth = inject(AuthService);
  return auth.isAuthed() || inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};
export const creatorGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isCreator() || inject(Router).createUrlTree(['/']);
};
