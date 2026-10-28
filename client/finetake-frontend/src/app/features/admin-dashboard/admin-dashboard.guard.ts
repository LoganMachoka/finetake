import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';

export const adminDashboardGuard: CanActivateFn = async (
  _route,
  state,
) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.accessToken && !(await auth.restore())) {
    return router.createUrlTree(['/login'], {
      queryParams: { returnUrl: state.url },
    });
  }

  if (auth.user()?.role !== 'SUPER_ADMIN') {
    return router.createUrlTree(['/']);
  }

  return true;
};