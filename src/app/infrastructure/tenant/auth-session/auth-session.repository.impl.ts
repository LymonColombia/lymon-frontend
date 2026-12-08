import { Injectable, inject } from '@angular/core';
import { AuthSessionRepository } from '@/domain/tenant/auth-session/auth-session.repository';
import { AuthUser } from '@/domain/tenant/auth/auth.model';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';

/** Adapts the session service that already owns this state to the domain port. */
@Injectable({ providedIn: 'root' })
export class AuthSessionRepositoryImpl extends AuthSessionRepository {
  private readonly userSessionService = inject(UserSessionService);

  setUser(user: AuthUser): void {
    this.userSessionService.setUser(user);
  }
}
