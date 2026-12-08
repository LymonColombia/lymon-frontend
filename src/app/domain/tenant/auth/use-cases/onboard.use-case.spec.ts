import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { AuthRepository } from '@/domain/tenant/auth/auth.repository';
import { SessionState } from '@/domain/tenant/auth/auth.model';
import { LoadSessionUseCase } from './load-session.use-case';
import { OnboardUseCase } from './onboard.use-case';

describe('OnboardUseCase', () => {
  const repo = { loadSession: vi.fn(), onboard: vi.fn() };
  const loadSession = { execute: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthRepository, useValue: repo },
        { provide: LoadSessionUseCase, useValue: loadSession },
      ],
    });
  });

  it('creates the tenant, then loads the session in it', async () => {
    const ready: SessionState = { kind: 'ready', user: { userId: 'u1', email: 'a@b.co', tenantId: 't1' } };
    repo.onboard.mockReturnValue(of(undefined));
    loadSession.execute.mockReturnValue(of(ready));

    const result = await firstValueFrom(
      TestBed.inject(OnboardUseCase).execute({ tenantName: 'Hotel Aurora', planType: 'TRIAL' }),
    );

    expect(repo.onboard).toHaveBeenCalledWith({ tenantName: 'Hotel Aurora', planType: 'TRIAL' });
    expect(result).toBe(ready);
  });
});
