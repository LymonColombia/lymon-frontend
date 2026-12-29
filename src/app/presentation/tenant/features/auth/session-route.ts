import { SessionState } from '@/domain/tenant/auth/auth.model';

/** Where a signed-in person goes next, given what the API said about their session. */
export function sessionRoute(state: SessionState): string {
  switch (state.kind) {
    case 'ready':
      return '/admin/dashboard';
    case 'onboarding':
      return '/register';
    case 'chooseTenant':
      return '/select-tenant';
    case 'blocked':
      return '/entrar';
  }
}
