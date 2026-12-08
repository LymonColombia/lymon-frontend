import { inject, Injectable } from '@angular/core';
import { Observable, switchMap } from 'rxjs';
import { AuthRepository } from '@/domain/tenant/auth/auth.repository';
import { OnboardRequest, SessionState } from '@/domain/tenant/auth/auth.model';
import { LoadSessionUseCase } from '@/domain/tenant/auth/use-cases/load-session.use-case';

/** Creates the person's tenant, then loads the session in it. */
@Injectable({ providedIn: 'root' })
export class OnboardUseCase {
  private readonly authRepository = inject(AuthRepository);
  private readonly loadSession = inject(LoadSessionUseCase);

  execute(data: OnboardRequest): Observable<SessionState> {
    return this.authRepository.onboard(data).pipe(switchMap(() => this.loadSession.execute()));
  }
}
