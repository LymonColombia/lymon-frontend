import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { EnterComponent } from './enter';
import { SessionState } from '@/domain/tenant/auth/auth.model';
import { LoadSessionUseCase } from '@/domain/tenant/auth/use-cases/load-session.use-case';
import { LymonAccountService } from '@/infrastructure/tenant/services/lymon-account.service';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import es from '@/presentation/tenant/features/auth/i18n/es.json';

const loadSession = { execute: vi.fn() };
const account = {
  renew: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  openWorkspaces: vi.fn(),
  openAccount: vi.fn(),
};
const tokenService = { clear: vi.fn(), startLymonSession: vi.fn() };

const fails = (status: number) => throwError(() => new HttpErrorResponse({ status }));
const ready = (hasAccess?: boolean): SessionState => ({
  kind: 'ready',
  user: { userId: 'u', email: 'a@b.co', tenantId: 'hotel-1', hasAccess },
});

async function open(query: Record<string, string> = {}) {
  await TestBed.configureTestingModule({
    imports: [
      EnterComponent,
      TranslocoTestingModule.forRoot({
        langs: { 'auth/es': es },
        translocoConfig: { availableLangs: ['es'], defaultLang: 'es' },
        preloadLangs: true,
      }),
    ],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
      },
      { provide: LoadSessionUseCase, useValue: loadSession },
      { provide: LymonAccountService, useValue: account },
      { provide: TokenService, useValue: tokenService },
    ],
  }).compileComponents();
  const goTo = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(EnterComponent);
  const settle = async () => {
    fixture.detectChanges();
    await new Promise((done) => setTimeout(done)); // the promises inside enter()
    fixture.detectChanges();
  };
  await settle();
  const page = fixture.nativeElement as HTMLElement;
  const click = async (text: string) => {
    [...page.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!.click();
    await settle();
  };
  return { goTo, page, click };
}

beforeEach(() => {
  vi.resetAllMocks();
  TestBed.resetTestingModule();
  account.renew.mockReturnValue(of(undefined));
});

describe('EnterComponent', () => {
  it('opens the hotel, after forgetting any older sign-in', async () => {
    loadSession.execute.mockReturnValue(of(ready(true)));
    const { goTo } = await open();

    expect(tokenService.clear).toHaveBeenCalledBefore(loadSession.execute);
    expect(tokenService.startLymonSession).toHaveBeenCalledWith('hotel-1');
    expect(goTo).toHaveBeenCalledWith('/admin/dashboard', { replaceUrl: true });
    expect(account.renew).not.toHaveBeenCalled();
  });

  it('renews an expired pass and opens the hotel', async () => {
    loadSession.execute.mockReturnValueOnce(fails(401)).mockReturnValueOnce(of(ready(true)));
    const { goTo } = await open();

    expect(goTo).toHaveBeenCalled();
  });

  it('goes to sign in only when the account says the session is over', async () => {
    loadSession.execute.mockReturnValue(fails(401));
    account.renew.mockReturnValue(fails(401));
    await open();

    expect(account.signIn).toHaveBeenCalledOnce();
  });

  it('stops with an error, instead of bouncing between sites, when a new pass is refused', async () => {
    loadSession.execute.mockReturnValue(fails(401));
    const { page } = await open();

    expect(account.signIn).not.toHaveBeenCalled();
    expect(page.textContent).toContain(es.enter.blocked.ERROR.title);
  });

  it.each([
    ['WORKSPACE_REQUIRED', es.enter.workspaces],
    ['PRODUCT_NOT_ENABLED', es.enter.contact],
    ['HOTEL_NOT_READY', es.enter.retry],
    ['HOTEL_NOT_LINKED', es.enter.contact],
  ] as const)('explains %s and offers “%s”', async (reason, action) => {
    loadSession.execute.mockReturnValue(of({ kind: 'blocked', reason }));
    const { page, goTo } = await open();

    expect(page.textContent).toContain(es.enter.blocked[reason].title);
    expect(page.querySelector('.actions .btn')?.textContent?.trim()).toBe(action);
    expect(tokenService.startLymonSession).not.toHaveBeenCalled();
    expect(goTo).not.toHaveBeenCalled();
  });

  it('waits with someone who has no role, and asks for a new pass on retry', async () => {
    loadSession.execute.mockReturnValueOnce(of(ready(false))).mockReturnValueOnce(of(ready(true)));
    const { page, click, goTo } = await open();
    expect(page.textContent).toContain(es.enter.blocked.NO_ROLE.title);

    await click(es.enter.retry);
    expect(account.renew).toHaveBeenCalledOnce();
    expect(goTo).toHaveBeenCalled();
  });

  it('says the workspace changed, and opens the new hotel only when asked', async () => {
    loadSession.execute.mockReturnValue(of(ready(true)));
    const { page, click, goTo } = await open({ changed: 'true' });
    expect(page.textContent).toContain(es.enter.blocked.WORKSPACE_CHANGED.title);
    expect(loadSession.execute).not.toHaveBeenCalled();

    await click(es.enter.continue);
    expect(goTo).toHaveBeenCalled();
  });
});
