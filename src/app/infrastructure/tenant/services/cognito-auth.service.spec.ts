import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import { environment } from '@env';
import { CognitoAuthService } from './cognito-auth.service';
import { TokenService } from './token.service';

const ORIGIN = globalThis.location.origin;

describe('CognitoAuthService', () => {
  let service: CognitoAuthService;
  let tokenService: TokenService;
  let http: HttpTestingController;
  let assign: ReturnType<typeof vi.fn<(url: string) => void>>;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    assign = vi.fn<(url: string) => void>();
    vi.spyOn(CognitoAuthService.prototype as unknown as { leaveApp(url: string): void }, 'leaveApp').mockImplementation(
      assign,
    );
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({ langs: {}, translocoConfig: { availableLangs: ['es', 'en'], defaultLang: 'es' } }),
      ],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CognitoAuthService);
    tokenService = TestBed.inject(TokenService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  /** Signs in and returns the URL the browser was sent to. */
  async function startSignIn(): Promise<URL> {
    await service.signIn();
    return new URL(assign.mock.calls[0][0] as string);
  }

  it('sends people to the hosted sign-in with PKCE, coming back to /auth/callback', async () => {
    const url = await startSignIn();

    expect(`${url.origin}${url.pathname}`).toBe(`${environment.cognito.loginUrl}/oauth2/authorize`);
    expect(url.searchParams.get('client_id')).toBe(environment.cognito.clientId);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/auth/callback`);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);
    expect(url.searchParams.get('state')).toBeTruthy();
  });

  it("shows the hosted pages in the app's language", async () => {
    expect((await startSignIn()).searchParams.get('lang')).toBe('es');

    TestBed.inject(TranslocoService).setActiveLang('en');
    await service.signUp();
    expect(new URL(assign.mock.calls[1][0] as string).searchParams.get('lang')).toBe('en');
  });

  it('sends people to the hosted sign-up for new accounts', async () => {
    await service.signUp();
    const url = new URL(assign.mock.calls[0][0] as string);
    expect(url.pathname).toBe('/signup');
  });

  it('swaps the code for tokens and stores the ID token as the API token', async () => {
    const state = (await startSignIn()).searchParams.get('state')!;

    const done = service.completeSignIn('the-code', state);
    const req = http.expectOne(`${environment.cognito.loginUrl}/oauth2/token`);
    const body = new URLSearchParams(req.request.body as string);
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('the-code');
    expect(body.get('redirect_uri')).toBe(`${ORIGIN}/auth/callback`);
    expect(body.get('code_verifier')).toMatch(/^[\w-]{64}$/);
    req.flush({ id_token: 'id-token', access_token: 'access-token', refresh_token: 'refresh-token' });
    await done;

    expect(tokenService.getAccessToken()).toBe('id-token');
    expect(tokenService.getRefreshToken()).toBe('refresh-token');
    expect(tokenService.getProvider()).toBe('cognito');
  });

  it('rejects a callback whose state this tab did not create', async () => {
    await startSignIn();

    await expect(service.completeSignIn('the-code', 'forged-state')).rejects.toThrow();
    expect(tokenService.isAuthenticated()).toBe(false);
  });

  it('rejects a callback when no sign-in was started', async () => {
    await expect(service.completeSignIn('the-code', 'any')).rejects.toThrow();
  });

  it('uses each sign-in attempt only once', async () => {
    const state = (await startSignIn()).searchParams.get('state')!;
    const first = service.completeSignIn('code', state);
    http.expectOne(`${environment.cognito.loginUrl}/oauth2/token`).flush({ id_token: 'a', access_token: 'b' });
    await first;

    await expect(service.completeSignIn('code', state)).rejects.toThrow();
  });

  it('builds the hosted sign-out URL back to the app', () => {
    const url = new URL(service.signOutUrl());
    expect(`${url.origin}${url.pathname}`).toBe(`${environment.cognito.loginUrl}/logout`);
    expect(url.searchParams.get('client_id')).toBe(environment.cognito.clientId);
    expect(url.searchParams.get('logout_uri')).toBe(`${ORIGIN}/`);
  });
});
