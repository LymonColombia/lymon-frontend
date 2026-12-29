import { of } from 'rxjs';
import { authInterceptor } from './auth.interceptor';
import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpHandlerFn, HttpRequest, HttpResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { environment } from '@env';
import { LymonAccountService } from '@/infrastructure/tenant/services/lymon-account.service';
import { TokenService } from '@/infrastructure/tenant/services/token.service';

describe('authInterceptor', () => {
  it.each([
    'https://lymon-prod-lyhost-uploads-1.s3.us-east-1.amazonaws.com/media/a.jpg?X-Amz-Signature=x',
    'https://acc.r2.cloudflarestorage.com/bucket/a.jpg?X-Amz-Signature=x',
  ])('passes non-API requests through without a token: %s', (url) => {
    const req = new HttpRequest('PUT', url, null);
    let forwarded: HttpRequest<unknown> | undefined;

    authInterceptor(req, (r) => {
      forwarded = r;
      return of(new HttpResponse());
    }).subscribe();

    expect(forwarded).toBe(req);
    expect(forwarded?.headers.has('Authorization')).toBe(false);
  });
});

// ─── Cognito sessions ────────────────────────────────────────────────────────

function jwt(expInSeconds: number): string {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + expInSeconds }));
  return `header.${payload.replaceAll('=', '')}.signature`;
}

describe('authInterceptor – Cognito sessions', () => {
  let tokenService: TokenService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: '**', children: [] }])],
    });
    tokenService = TestBed.inject(TokenService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  function send(url = '/api/properties'): HttpRequest<unknown>[] {
    const forwarded: HttpRequest<unknown>[] = [];
    const next: HttpHandlerFn = (r) => {
      forwarded.push(r);
      return of(new HttpResponse());
    };
    // A failed refresh errors the request on purpose; the tests check its effects instead.
    TestBed.runInInjectionContext(() =>
      authInterceptor(new HttpRequest('GET', url), next).subscribe({ error: () => undefined }),
    );
    return forwarded;
  }

  it('sends the ID token and the chosen tenant to the API', () => {
    const idToken = jwt(3600);
    tokenService.store({ accessToken: idToken, refreshToken: 'opaque' }, 'cognito');
    tokenService.setTenantId('tenant-2');

    const [req] = send();

    expect(req.headers.get('Authorization')).toBe(`Bearer ${idToken}`);
    expect(req.headers.get('X-Tenant-Id')).toBe('tenant-2');
  });

  it('sends no X-Tenant-Id until a tenant is chosen', () => {
    tokenService.store({ accessToken: jwt(3600), refreshToken: 'opaque' }, 'cognito');

    const [req] = send();

    expect(req.headers.has('X-Tenant-Id')).toBe(false);
  });

  it('refreshes an expiring ID token at Cognito, keeping the opaque refresh token', () => {
    tokenService.store({ accessToken: jwt(10), refreshToken: 'opaque-refresh' }, 'cognito');
    const fresh = jwt(3600);

    const forwarded = send();
    const refresh = http.expectOne(`${environment.cognito.loginUrl}/oauth2/token`);
    expect(refresh.request.body).toContain('grant_type=refresh_token');
    expect(refresh.request.body).toContain('refresh_token=opaque-refresh');
    refresh.flush({ id_token: fresh, access_token: 'unused' });

    expect(forwarded[0].headers.get('Authorization')).toBe(`Bearer ${fresh}`);
    expect(tokenService.getAccessToken()).toBe(fresh);
    expect(tokenService.getRefreshToken()).toBe('opaque-refresh');
    expect(tokenService.getProvider()).toBe('cognito');
  });

  it('ends the session when Cognito refuses the refresh', () => {
    tokenService.store({ accessToken: jwt(10), refreshToken: 'revoked' }, 'cognito');

    const forwarded = send();
    http
      .expectOne(`${environment.cognito.loginUrl}/oauth2/token`)
      .flush({ error: 'invalid_grant' }, { status: 400, statusText: 'Bad Request' });

    expect(forwarded).toEqual([]);
    expect(tokenService.isAuthenticated()).toBe(false);
  });
});

// ─── Lymon account sessions ──────────────────────────────────────────────────

describe('authInterceptor – Lymon account sessions', () => {
  const RENEW = `${environment.lymonAccountUrl}/api/session/refresh`;
  const UNAUTHORIZED = { status: 401, statusText: 'Unauthorized' };
  let tokenService: TokenService;
  let backend: HttpTestingController;
  let client: HttpClient;
  let leave: ReturnType<typeof vi.fn>;

  function setUp() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
      ],
    });
    tokenService = TestBed.inject(TokenService);
    backend = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
    leave = vi.fn();
    (TestBed.inject(LymonAccountService) as unknown as { leaveApp: unknown }).leaveApp = leave;
  }

  function get(url = '/api/properties') {
    const seen = { value: undefined as unknown, status: undefined as number | undefined };
    client.get(url).subscribe({
      next: (value) => (seen.value = value),
      error: (e: { status?: number }) => (seen.status = e.status),
    });
    return seen;
  }

  beforeEach(() => {
    localStorage.clear();
    setUp();
    tokenService.startLymonSession('hotel-1');
  });

  afterEach(() => {
    backend.verify();
    localStorage.clear();
  });

  it('relies on the cookie, says which hotel the tab shows and drops older tokens', () => {
    tokenService.store({ accessToken: jwt(3600), refreshToken: 'old' }, 'cognito');
    tokenService.startLymonSession('hotel-1');

    get();
    const { request } = backend.expectOne('/api/properties');

    expect(request.headers.has('Authorization')).toBe(false);
    expect(request.headers.get('X-Tenant-Id')).toBe('hotel-1');
    expect(localStorage.getItem('lymon_access_token')).toBeNull();
  });

  it('renews the pass once for several requests, and repeats them', () => {
    const answers = [get('/api/a'), get('/api/b')];
    for (const url of ['/api/a', '/api/b']) backend.expectOne(url).flush(null, UNAUTHORIZED);

    const renew = backend.expectOne(RENEW);
    expect(renew.request.withCredentials).toBe(true);
    renew.flush(null, { status: 204, statusText: 'No Content' });
    for (const url of ['/api/a', '/api/b']) backend.expectOne(url).flush('ok');

    expect(answers.map((a) => a.value)).toEqual(['ok', 'ok']);
    expect(leave).not.toHaveBeenCalled();
  });

  it('goes to sign in when the account says the session is over', () => {
    const answer = get();
    backend.expectOne('/api/properties').flush(null, UNAUTHORIZED);
    backend.expectOne(RENEW).flush(null, UNAUTHORIZED);

    expect(answer.status).toBe(401);
    expect(tokenService.isAuthenticated()).toBe(false);
    expect(leave).toHaveBeenCalledWith(
      `${environment.lymonAccountUrl}/login?redirect_uri=${encodeURIComponent(`${location.origin}/entrar`)}`,
    );
  });

  it('keeps the session when the account can’t be reached', () => {
    get();
    backend.expectOne('/api/properties').flush(null, UNAUTHORIZED);
    backend.expectOne(RENEW).error(new ProgressEvent('error'));

    expect(tokenService.isAuthenticated()).toBe(true);
    expect(leave).not.toHaveBeenCalled();
  });

  it('never loops when a new pass is refused too', () => {
    const answer = get();
    backend.expectOne('/api/properties').flush(null, UNAUTHORIZED);
    backend.expectOne(RENEW).flush(null, { status: 204, statusText: 'No Content' });
    backend.expectOne('/api/properties').flush(null, UNAUTHORIZED);

    expect(answer.status).toBe(401);
    expect(leave).not.toHaveBeenCalled();
  });

  it.each([
    [409, 'WORKSPACE_CHANGED', '/entrar?changed=true'],
    [403, 'PRODUCT_NOT_ENABLED', '/entrar'],
  ])('leaves the hotel on %i %s', (status, code, url) => {
    get();
    backend.expectOne('/api/properties').flush({ code }, { status, statusText: 'x' });

    expect(leave).toHaveBeenCalledWith(url);
  });

  it('stays put on an ordinary 403', () => {
    get();
    backend.expectOne('/api/properties').flush({ message: 'no' }, { status: 403, statusText: 'x' });

    expect(leave).not.toHaveBeenCalled();
  });

  it('keeps saying which hotel this tab shows after another tab opens a different one', () => {
    localStorage.setItem('lymon_tenant_id', 'hotel-2'); // what the other tab does

    get();
    expect(backend.expectOne('/api/properties').request.headers.get('X-Tenant-Id')).toBe('hotel-1');
  });

  it('keeps its session and hotel while another tab goes through /entrar', () => {
    localStorage.clear(); // what the other tab does

    get();
    const request = backend.expectOne('/api/properties');
    expect(request.request.headers.get('X-Tenant-Id')).toBe('hotel-1');
    request.flush({ code: 'PRODUCT_NOT_ENABLED' }, { status: 403, statusText: 'x' });
    expect(leave).toHaveBeenCalledWith('/entrar');
  });

  it('sends nothing from an older session that another tab signed out', async () => {
    tokenService.store({ accessToken: jwt(3600), refreshToken: 'r' }, 'cognito');
    await TestBed.inject(Router).navigateByUrl('/admin/properties');
    localStorage.clear();

    get();
    expect(backend.match('/api/properties')).toHaveLength(0);
  });

  it('stops a tab left open with an older session before it writes into the new hotel', async () => {
    localStorage.clear();
    setUp();
    await TestBed.inject(Router).navigateByUrl('/admin/properties');
    localStorage.setItem('lymon_auth_provider', 'lymon');
    localStorage.setItem('lymon_tenant_id', 'hotel-2');

    get();
    backend.expectNone('/api/properties');
    expect(leave).toHaveBeenCalledWith('/entrar?changed=true');
  });

  it('sends an older session to the Lymon account once its hotel is linked', () => {
    tokenService.store({ accessToken: jwt(3600), refreshToken: 'r' }, 'cognito');

    get();
    backend.expectOne('/api/properties').flush({ code: 'USE_LYMON_ACCOUNT' }, { status: 403, statusText: 'x' });
    expect(leave).toHaveBeenCalledWith('/entrar');
  });

  it('explains to someone whose role was taken away, only if they can enter through Lymon', () => {
    const noRole = () => {
      get();
      backend.expectOne('/api/properties').flush({ code: 'NO_ROLE' }, { status: 403, statusText: 'x' });
    };

    tokenService.store({ accessToken: jwt(3600), refreshToken: 'r' }, 'cognito');
    noRole();
    expect(leave).not.toHaveBeenCalled();

    tokenService.startLymonSession('hotel-1');
    noRole();
    expect(leave).toHaveBeenCalledWith('/entrar');
  });
});
