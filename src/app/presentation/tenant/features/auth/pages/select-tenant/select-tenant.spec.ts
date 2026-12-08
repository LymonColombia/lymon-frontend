import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { SelectTenantComponent } from './select-tenant';
import { LoadSessionUseCase } from '@/domain/tenant/auth/use-cases/load-session.use-case';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { SessionState } from '@/domain/tenant/auth/auth.model';
import es from '@/presentation/tenant/features/auth/i18n/es.json';

const loadSession = { execute: vi.fn() };
const tokenService = { setTenantId: vi.fn() };
const TENANTS = [
  { id: 't1', name: 'Hotel Aurora' },
  { id: 't2', name: 'Hostal Sol' },
];
const CHOOSE: SessionState = { kind: 'chooseTenant', tenants: TENANTS };
const READY: SessionState = { kind: 'ready', user: { userId: 'u', email: 'a@b.co', tenantId: 't2' } };

async function setup() {
  await TestBed.configureTestingModule({
    imports: [
      SelectTenantComponent,
      TranslocoTestingModule.forRoot({ langs: { 'auth/es': es }, translocoConfig: { availableLangs: ['es'], defaultLang: 'es' }, preloadLangs: true }),
    ],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: LoadSessionUseCase, useValue: loadSession },
      { provide: TokenService, useValue: tokenService },
    ],
  }).compileComponents();
  const byUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SelectTenantComponent);
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement, byUrl };
}

beforeEach(() => {
  vi.clearAllMocks();
  TestBed.resetTestingModule();
});

describe('SelectTenantComponent', () => {
  it('lists the tenants the API offers', async () => {
    loadSession.execute.mockReturnValue(of(CHOOSE));
    const { el } = await setup();

    const names = [...el.querySelectorAll('.tenants button')].map((b) => b.textContent!.trim());
    expect(names).toEqual(['Hotel Aurora', 'Hostal Sol']);
  });

  it('remembers the chosen tenant and goes to the dashboard', async () => {
    loadSession.execute.mockReturnValueOnce(of(CHOOSE)).mockReturnValueOnce(of(READY));
    const { component, byUrl } = await setup();

    component.choose(TENANTS[1]);

    expect(tokenService.setTenantId).toHaveBeenCalledWith('t2');
    expect(byUrl).toHaveBeenCalledWith('/admin/dashboard', { replaceUrl: true });
  });

  it('moves on when there is nothing to choose', async () => {
    loadSession.execute.mockReturnValue(of({ kind: 'onboarding' } satisfies SessionState));
    const { byUrl } = await setup();

    expect(byUrl).toHaveBeenCalledWith('/register', { replaceUrl: true });
  });

  it('offers a retry when the tenants cannot be loaded', async () => {
    loadSession.execute.mockReturnValueOnce(throwError(() => new Error('down'))).mockReturnValueOnce(of(CHOOSE));
    const { fixture, component, el } = await setup();
    expect(component.status()).toBe('error');

    el.querySelector<HTMLButtonElement>('button')!.click();
    fixture.detectChanges();

    expect(component.status()).toBe('ready');
    expect(component.tenants()).toEqual(TENANTS);
  });
});
