import { Observable } from 'rxjs';
import { OnboardRequest, SessionState } from '@/domain/tenant/auth/auth.model';

export abstract class AuthRepository {
  /** Who the API says the signed-in person is, in the current tenant. */
  abstract loadSession(): Observable<SessionState>;
  abstract onboard(data: OnboardRequest): Observable<void>;
}
