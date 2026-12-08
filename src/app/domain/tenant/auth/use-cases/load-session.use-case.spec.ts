import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { AuthRepository } from '@/domain/tenant/auth/auth.repository';
import { AuthSessionRepository } from '@/domain/tenant/auth-session/auth-session.repository';
import { SessionState } from '@/domain/tenant/auth/auth.model';
import { LoadSessionUseCase } from './load-session.use-case';

describe('LoadSessionUseCase', () => {
  const repo = { loadSession: vi.fn(), onboard: vi.fn() };
  const session = { setUser: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthRepository, useValue: repo },
        { provide: AuthSessionRepository, useValue: session },
      ],
    });
  });

  it('keeps the user when the session is ready', async () => {
    const state: SessionState = { kind: 'ready', user: { userId: 'u1', email: 'a@b.co', tenantId: 't1' } };
    repo.loadSession.mockReturnValue(of(state));

    await expect(firstValueFrom(TestBed.inject(LoadSessionUseCase).execute())).resolves.toBe(state);
    expect(session.setUser).toHaveBeenCalledWith(state.user);
  });

  it.each<SessionState>([{ kind: 'onboarding' }, { kind: 'chooseTenant', tenants: [] }])(
    'keeps no user while the session is not ready (%o)',
    async (state) => {
      repo.loadSession.mockReturnValue(of(state));

      await firstValueFrom(TestBed.inject(LoadSessionUseCase).execute());
      expect(session.setUser).not.toHaveBeenCalled();
    },
  );
});
