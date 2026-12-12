import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, convertToParamMap, provideRouter } from '@angular/router';
import { CognitoAuthService } from '@/infrastructure/tenant/services/cognito-auth.service';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { lymonLoginGuard } from './lymon-login.guard';

const cognito = { signIn: vi.fn(), signUp: vi.fn() };
const tokens = { isAuthenticated: vi.fn() };

function run(to: 'signIn' | 'signUp', query: Record<string, string> = {}) {
  const route = { queryParamMap: convertToParamMap(query) } as ActivatedRouteSnapshot;
  return TestBed.runInInjectionContext(() => lymonLoginGuard(to)(route, {} as RouterStateSnapshot));
}

beforeEach(() => {
  vi.clearAllMocks();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: CognitoAuthService, useValue: cognito },
      { provide: TokenService, useValue: tokens },
    ],
  });
});

describe('lymonLoginGuard – sin sesión', () => {
  beforeEach(() => tokens.isAuthenticated.mockReturnValue(false));

  it('"Iniciar sesión" va directo al inicio de sesión de Lymon', () => {
    expect(run('signIn')).toBe(false);
    expect(cognito.signIn).toHaveBeenCalledTimes(1);
    expect(cognito.signUp).not.toHaveBeenCalled();
  });

  it('"Pruébalo gratis" va directo a crear la cuenta Lymon', () => {
    expect(run('signUp')).toBe(false);
    expect(cognito.signUp).toHaveBeenCalledTimes(1);
    expect(cognito.signIn).not.toHaveBeenCalled();
  });

  it('muestra la página de inicio de sesión si el regreso de Lymon falló (sin bucle)', () => {
    expect(run('signIn', { signInFailed: 'true' })).toBe(true);
    expect(cognito.signIn).not.toHaveBeenCalled();
  });
});

describe('lymonLoginGuard – con sesión', () => {
  beforeEach(() => tokens.isAuthenticated.mockReturnValue(true));

  it('/login lleva al panel', () => {
    const result = run('signIn') as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(result)).toBe('/admin/dashboard');
    expect(cognito.signIn).not.toHaveBeenCalled();
  });

  it('/register abre el asistente de lyhost', () => {
    expect(run('signUp')).toBe(true);
    expect(cognito.signUp).not.toHaveBeenCalled();
  });
});
