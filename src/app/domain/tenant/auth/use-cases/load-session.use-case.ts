import { inject, Injectable } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { AuthRepository } from '@/domain/tenant/auth/auth.repository';
import { AuthSessionRepository } from '@/domain/tenant/auth-session/auth-session.repository';
import { SessionState } from '@/domain/tenant/auth/auth.model';

/** Asks the API who is signed in and, when they can work in a tenant, keeps that user. */
@Injectable({ providedIn: 'root' })
export class LoadSessionUseCase {
  private readonly authRepository = inject(AuthRepository);
  private readonly session = inject(AuthSessionRepository);

  execute(): Observable<SessionState> {
    return this.authRepository.loadSession().pipe(
      tap((state) => {
        if (state.kind === 'ready') this.session.setUser(state.user);
      }),
    );
  }
}
