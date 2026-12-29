import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { AuthCallbackComponent } from './auth-callback';
import { LoadSessionUseCase } from '@/domain/tenant/auth/use-cases/load-session.use-case';
import { CognitoAuthService } from '@/infrastructure/tenant/services/cognito-auth.service';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { SessionState } from '@/domain/tenant/auth/auth.model';
import es from '@/presentation/tenant/features/auth/i18n/es.json';

const cognito = { completeSignIn: vi.fn() };
const loadSession = { execute: vi.fn() };
const tokenService = { clear: vi.fn() };

async function run(query: Record<string, string>) {
  await TestBed.configureTestingModule({
    imports: [
      AuthCallbackComponent,
      TranslocoTestingModule.forRoot({ langs: { 'auth/es': es }, translocoConfig: { availableLangs: ['es'], defaultLang: 'es' }, preloadLangs: true }),
    ],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
      { provide: CognitoAuthService, useValue: cognito },
      { provide: LoadSessionUseCase, useValue: loadSession },
      { provide: TokenService, useValue: tokenService },
    ],
  }).compileComponents();
  const router = TestBed.inject(Router);
  const byUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(AuthCallbackComponent);
  await fixture.componentInstance.ngOnInit();
  return { byUrl, navigate };
}

beforeEach(() => {
  vi.clearAllMocks();
  TestBed.resetTestingModule();
  cognito.completeSignIn.mockResolvedValue(undefined);
});

describe('AuthCallbackComponent', () => {
  it.each<[SessionState, string]>([
    [{ kind: 'ready', user: { userId: 'u', email: 'a@b.co', tenantId: 't' } }, '/admin/dashboard'],
    [{ kind: 'onboarding' }, '/register'],
    [{ kind: 'chooseTenant', tenants: [] }, '/select-tenant'],
    [{ kind: 'blocked', reason: 'USE_LYMON_ACCOUNT' }, '/entrar'],
  ])('finishes the sign-in and routes a %o session to %s', async (session, route) => {
    loadSession.execute.mockReturnValue(of(session));

    const { byUrl } = await run({ code: 'c', state: 's' });

    expect(cognito.completeSignIn).toHaveBeenCalledWith('c', 's');
    expect(byUrl).toHaveBeenCalledWith(route, { replaceUrl: true });
  });

  it('goes back to /login with an error when the Lymon login returned no code', async () => {
    const { navigate } = await run({ error: 'access_denied' });

    expect(cognito.completeSignIn).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { signInFailed: true }, replaceUrl: true });
  });

  it('clears the half-made session when loading it fails', async () => {
    loadSession.execute.mockReturnValue(throwError(() => new Error('API down')));

    const { navigate } = await run({ code: 'c', state: 's' });

    expect(tokenService.clear).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { signInFailed: true }, replaceUrl: true });
  });
});
