import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { TokenService } from '@/infrastructure/tenant/services/token.service';

/** Public pages a signed-in tenant skips: they go straight to the dashboard. */
export const adminPublicGuard: CanActivateFn = () => {
  if (!inject(TokenService).isAuthenticated()) return true;
  return inject(Router).createUrlTree(['/admin/dashboard']);
};
