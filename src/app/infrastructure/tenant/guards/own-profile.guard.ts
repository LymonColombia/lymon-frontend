import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { TokenService } from '@/infrastructure/tenant/services/token.service';

/** LyHost's own settings (business name, password): linked hotels have them in the Lymon account. */
export const ownProfileGuard: CanActivateFn = () =>
  inject(TokenService).getProvider() !== 'lymon' ||
  inject(Router).createUrlTree(['/admin/dashboard']);
