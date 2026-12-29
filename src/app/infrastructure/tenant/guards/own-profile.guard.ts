import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { TokenService } from '@/infrastructure/tenant/services/token.service';

/** Pages that linked hotels have in the Lymon account instead. */
const unlessLinked =
  (instead: string): CanActivateFn =>
  () =>
    inject(TokenService).getProvider() !== 'lymon' || inject(Router).createUrlTree([instead]);

/** LyHost's own settings: business name and password. */
export const ownProfileGuard = unlessLinked('/admin/dashboard');
/** Creating an employee with a password: linked hotels invite people in Miembros. */
export const ownTeamGuard = unlessLinked('/admin/staff');
