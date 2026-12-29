import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { CognitoAuthService } from '@/infrastructure/tenant/services/cognito-auth.service';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { environment } from '@env';

/**
 * /login and /register for people who aren't signed in: straight to the Lymon login (Cognito),
 * to sign in or to create their Lymon account. /auth/callback brings them back and sends a new
 * account on to /register (the lyhost onboarding stepper).
 *
 * - Signed in already: /login goes to the dashboard, /register opens the stepper.
 * - /login?signInFailed=true (set by /auth/callback) shows lyhost's login page with the error
 *   instead, so a broken round trip doesn't loop between here and Cognito.
 * - LOCAL_AUTH: /login shows the email+password form and /register goes to /login.
 */
export function lymonLoginGuard(to: 'signIn' | 'signUp'): CanActivateFn {
  return (route) => {
    if (inject(TokenService).isAuthenticated()) {
      return to === 'signIn' ? inject(Router).createUrlTree(['/admin/dashboard']) : true;
    }
    if (environment.localAuth) return to === 'signIn' || inject(Router).createUrlTree(['/login']);
    if (route.queryParamMap.get('signInFailed') === 'true') return true;
    void inject(CognitoAuthService)[to]();
    return false;
  };
}
