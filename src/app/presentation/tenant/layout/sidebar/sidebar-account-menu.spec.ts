import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { SidebarComponent } from './sidebar';
import { GetTenantProfileUseCase } from '@/domain/tenant/tenant/use-cases/get-tenant-profile.use-case';
import { LymonAccountService } from '@/infrastructure/tenant/services/lymon-account.service';
import { CognitoAuthService } from '@/infrastructure/tenant/services/cognito-auth.service';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';

const account = {
  profile: vi.fn(),
  openAccount: vi.fn(),
  openWorkspaces: vi.fn(),
  signOut: vi.fn(),
};

function menu(start: (tokens: TokenService) => void) {
  TestBed.configureTestingModule({
    imports: [SidebarComponent],
    providers: [
      provideRouter([]),
      { provide: LymonAccountService, useValue: account },
      { provide: CognitoAuthService, useValue: {} },
      {
        provide: GetTenantProfileUseCase,
        useValue: { execute: () => of({ data: { name: 'Hotel Ana' } }) },
      },
    ],
  });
  start(TestBed.inject(TokenService));
  TestBed.inject(UserSessionService).setUser({
    userId: 'u',
    email: 'ana@example.com',
    tenantId: 't',
  });
  const fixture = TestBed.createComponent(SidebarComponent);
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  page.querySelector<HTMLButtonElement>('.me-gear')!.click();
  fixture.detectChanges();
  const items = () => [...page.querySelectorAll<HTMLButtonElement>('.me [role="menuitem"]')];
  return {
    header: () => page.querySelector('.account')?.textContent ?? null,
    items: () => items().map((i) => i.textContent?.trim()),
    click: (text: string) => {
      items()
        .find((i) => i.textContent?.trim() === text)!
        .click();
      fixture.detectChanges();
    },
    confirm: () =>
      (fixture.componentInstance as unknown as { confirmLogout(): void }).confirmLogout(),
  };
}

describe('SidebarComponent – account menu', () => {
  const profile = { name: 'Ana Gómez', email: 'ana@example.com', workspaces: 2 };
  const lymon = (tokens: TokenService) => tokens.startLymonSession('t');

  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    account.profile.mockReturnValue(of(profile));
  });
  afterEach(() => localStorage.clear());

  it('shows who is signed in and leads to the Lymon account', () => {
    const m = menu(lymon);

    for (const text of ['Ana Gómez', 'ana@example.com', 'Hotel Ana'])
      expect(m.header()).toContain(text);
    expect(m.items()).toEqual(['Mi cuenta Lymon', 'Cambiar espacio', 'Cerrar sesión']);
    m.click('Mi cuenta Lymon');
    expect(account.openAccount).toHaveBeenCalled();
  });

  it('offers to switch only to someone with several workspaces', () => {
    account.profile.mockReturnValue(of({ ...profile, workspaces: 1 }));
    expect(menu(lymon).items()).not.toContain('Cambiar espacio');
  });

  it('still works when the account doesn’t answer', () => {
    account.profile.mockReturnValue(throwError(() => new Error('offline')));
    const m = menu(lymon);

    expect(m.header()).toContain('ana@example.com');
    expect(m.items()).toEqual(['Mi cuenta Lymon', 'Cambiar espacio', 'Cerrar sesión']);
  });

  it('signs out of the Lymon account', () => {
    const m = menu(lymon);
    m.confirm();

    expect(account.signOut).toHaveBeenCalled();
    expect(TestBed.inject(TokenService).isAuthenticated()).toBe(false);
  });

  it('stays as it was for the older sign-in', () => {
    const m = menu((tokens) => tokens.store({ accessToken: 'a', refreshToken: 'b' }, 'cognito'));

    expect(m.header()).toBeNull();
    expect(m.items()).toEqual(['Configuración', 'Cerrar sesión']);
    expect(account.profile).not.toHaveBeenCalled();
  });
});
