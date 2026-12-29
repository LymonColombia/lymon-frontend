import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { AuthRepositoryImpl } from './auth.repository.impl';

describe('AuthRepositoryImpl', () => {
  let repo: AuthRepositoryImpl;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    repo = TestBed.inject(AuthRepositoryImpl);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const me = { userId: 'u1', email: 'ana@hotel.com', tenantId: 't1', planType: 'TRIAL', role: 'STAFF', emailVerified: true };

  it('maps GET /auth/me to a ready session', async () => {
    const result = firstValueFrom(repo.loadSession());
    http.expectOne('/api/auth/me').flush({ data: { ...me, isOwner: false } });

    await expect(result).resolves.toEqual({ kind: 'ready', user: me });
  });

  it('maps ONBOARDING_REQUIRED to the onboarding state', async () => {
    const result = firstValueFrom(repo.loadSession());
    http.expectOne('/api/auth/me').flush({ code: 'ONBOARDING_REQUIRED' }, { status: 403, statusText: 'Forbidden' });

    await expect(result).resolves.toEqual({ kind: 'onboarding' });
  });

  it('maps TENANT_SELECTION_REQUIRED to the tenant choice, with the tenants', async () => {
    const tenants = [
      { id: 't1', name: 'Hotel Aurora' },
      { id: 't2', name: 'Hostal Sol' },
    ];
    const result = firstValueFrom(repo.loadSession());
    http
      .expectOne('/api/auth/me')
      .flush({ code: 'TENANT_SELECTION_REQUIRED', tenants }, { status: 403, statusText: 'Forbidden' });

    await expect(result).resolves.toEqual({ kind: 'chooseTenant', tenants });
  });

  it('maps the Lymon account’s refusals to a blocked session', async () => {
    const result = firstValueFrom(repo.loadSession());
    http.expectOne('/api/auth/me').flush({ code: 'HOTEL_NOT_READY' }, { status: 403, statusText: 'Forbidden' });

    await expect(result).resolves.toEqual({ kind: 'blocked', reason: 'HOTEL_NOT_READY' });
  });

  it('passes other errors on', async () => {
    const result = firstValueFrom(repo.loadSession());
    http.expectOne('/api/auth/me').flush({ message: 'nope' }, { status: 403, statusText: 'Forbidden' });

    await expect(result).rejects.toMatchObject({ status: 403 });
  });

  it('posts the onboarding data', async () => {
    const result = firstValueFrom(repo.onboard({ tenantName: 'Hotel Aurora', planType: 'TRIAL' }));
    const req = http.expectOne('/api/onboarding');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ tenantName: 'Hotel Aurora', planType: 'TRIAL' });
    req.flush({ data: { tenantId: 't1', userId: 'u1' } });

    await expect(result).resolves.toBeUndefined();
  });
});
