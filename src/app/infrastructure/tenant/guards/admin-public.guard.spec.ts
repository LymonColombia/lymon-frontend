import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { adminPublicGuard } from './admin-public.guard';

const tokens = { isAuthenticated: vi.fn() };

function run() {
  return TestBed.runInInjectionContext(() =>
    adminPublicGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
  );
}

beforeEach(() => {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: TokenService, useValue: tokens }],
  });
});

describe('adminPublicGuard', () => {
  it('deja ver la página sin sesión', () => {
    tokens.isAuthenticated.mockReturnValue(false);
    expect(run()).toBe(true);
  });

  it('con sesión manda al panel', () => {
    tokens.isAuthenticated.mockReturnValue(true);
    const result = run() as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(result)).toBe('/admin/dashboard');
  });
});
