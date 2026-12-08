import { of } from 'rxjs';
import { authInterceptor } from './auth.interceptor';
import { TestBed } from '@angular/core/testing';
import { HttpHandlerFn, HttpRequest, HttpResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { environment } from '@env';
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
