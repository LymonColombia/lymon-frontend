import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { LoginComponent } from './login';
import { CognitoAuthService } from '@/infrastructure/tenant/services/cognito-auth.service';
import es from '@/presentation/tenant/features/auth/i18n/es.json';
import en from '@/presentation/tenant/features/auth/i18n/en.json';

const mockCognito = { signIn: vi.fn(), signUp: vi.fn() };

async function setup(lang: 'es' | 'en' = 'es', query: Record<string, string> = {}) {
  await TestBed.configureTestingModule({
    imports: [
      LoginComponent,
      TranslocoTestingModule.forRoot({
        langs: { 'auth/es': es, 'auth/en': en },
        translocoConfig: { availableLangs: ['es', 'en'], defaultLang: lang },
        preloadLangs: true,
      }),
    ],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: CognitoAuthService, useValue: mockCognito },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(LoginComponent);
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
}

beforeEach(() => {
  vi.clearAllMocks();
  TestBed.resetTestingModule();
  mockCognito.signIn.mockResolvedValue(undefined);
  mockCognito.signUp.mockResolvedValue(undefined);
});

// ─── Inicio de sesión con la cuenta Lymon ────────────────────────────────────
describe('LoginComponent – cuenta Lymon', () => {
  it('envía a iniciar sesión en Lymon al enviar el formulario', async () => {
    const { fixture, component, el } = await setup();
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(mockCognito.signIn).toHaveBeenCalledTimes(1);
    expect(component.isRedirecting()).toBe(true);
    expect(el.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
  });

  it('envía a crear la cuenta Lymon desde "Pruébalo gratis"', async () => {
    const { component } = await setup();
    component.signUp();
    expect(mockCognito.signUp).toHaveBeenCalledTimes(1);
    expect(mockCognito.signIn).not.toHaveBeenCalled();
    expect(component.isRedirecting()).toBe(true);
  });

  it('no pide correo ni contraseña: los pide el inicio de sesión de Lymon', async () => {
    const { el } = await setup();
    expect(el.querySelector('input[type="email"], input[type="password"]')).toBeNull();
  });
});

// ─── Avisos ──────────────────────────────────────────────────────────────────
describe('LoginComponent – avisos', () => {
  it('avisa cuando la sesión expiró', async () => {
    const { el } = await setup('es', { sessionExpired: 'true' });
    expect(el.querySelector('.banner.warning')!.textContent!.trim()).toBe(es.login.sessionExpired);
  });

  it('avisa cuando el inicio de sesión falló', async () => {
    const { el } = await setup('es', { signInFailed: 'true' });
    expect(el.querySelector('[role="alert"]')!.textContent!.trim()).toBe(es.login.errors.signInFailed);
  });

  it('no muestra avisos por defecto', async () => {
    const { el } = await setup();
    expect(el.querySelector('.banner')).toBeNull();
  });
});

// ─── Idioma ──────────────────────────────────────────────────────────────────
describe('LoginComponent – idioma', () => {
  it('muestra el texto en inglés cuando el idioma activo es inglés', async () => {
    const { el } = await setup('en');
    expect(el.querySelector('button[type="submit"]')!.textContent!.trim()).toBe(en.login.submit);
  });

  it('el inglés tiene exactamente las mismas claves que el español', () => {
    const keys = (o: object, path = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        v && typeof v === 'object' ? keys(v, `${path}${k}.`) : [`${path}${k}`],
      );
    expect(keys(en)).toEqual(keys(es));
  });
});
