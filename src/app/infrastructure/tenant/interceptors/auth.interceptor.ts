import { inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, map, shareReplay, switchMap, throwError } from 'rxjs';
import { environment } from '@env';
import { AuthMapper, SessionErrorDto } from '@/infrastructure/tenant/auth/auth.mapper';
import { LymonAccountService } from '@/infrastructure/tenant/services/lymon-account.service';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { refreshCognitoIdToken } from '@/infrastructure/tenant/services/cognito-auth.service';

const REFRESH_THRESHOLD_SECONDS = 60;
const AUTH_REFRESH_PATH = `${environment.auth.endpoint}/refresh`;
/** Whoever asks for this reads the blocked session from the answer (AuthRepository.loadSession). */
const ME_URL = `${environment.apiUrl}${environment.auth.endpoint}/me`;

/**
 * The staff token goes to our API only. Anything else (presigned S3/R2 upload URLs) passes
 * through untouched: S3 rejects a presigned request that also carries an Authorization header.
 */
function isOwnApi(url: string): boolean {
  return url.startsWith(`${environment.apiUrl}/`);
}

interface RefreshResponse {
  data?: {
    accessToken?: string;
    refreshToken?: string;
  };
  accessToken?: string;
  refreshToken?: string;
}

let refreshInFlight$: Observable<string> | null = null;

export const authInterceptor: HttpInterceptorFn = (incoming, next) => {
  if (!isOwnApi(incoming.url) || isGuestRequest(incoming.url)) {
    return next(incoming);
  }

  const account = inject(LymonAccountService);
  const tokenService = inject(TokenService);
  const withLymon = tokenService.getProvider() === 'lymon';
  const answered = (response: ReturnType<HttpHandlerFn>) =>
    incoming.url === ME_URL
      ? response
      : response.pipe(catchError((e: unknown) => leaveIfBlocked(e, account, withLymon)));

  if (withLymon) {
    return answered(sendWithLymonAccount(incoming, next, tokenService, account, inject(Router)));
  }

  // Someone in several tenants picked one (select-tenant page): the API scopes every call to it.
  const tenantId = tokenService.getTenantId();
  const req = tenantId ? incoming.clone({ setHeaders: { 'X-Tenant-Id': tenantId } }) : incoming;
  const http = inject(HttpClient);
  const router = inject(Router);
  const accessToken = tokenService.getAccessToken();

  if (!accessToken && router.url.startsWith('/admin')) {
    // Signed out in another tab. The browser would attach the Lymon account's cookie by itself, and
    // this could be saved into whichever hotel is open there.
    return throwError(() => new Error('This tab has no session'));
  }

  if (!accessToken || isRefreshRequest(req.url)) {
    return next(req);
  }

  if (!isTokenExpiringSoon(accessToken, REFRESH_THRESHOLD_SECONDS)) {
    return answered(next(addAuthorizationHeader(req, accessToken))).pipe(
      catchError((error: unknown) => {
        if (!(error instanceof HttpErrorResponse) || error.status !== 401) {
          return throwError(() => error);
        }

        if (!canRefresh(tokenService)) {
          tokenService.clear();
          router.navigate(['/login'], { queryParams: { sessionExpired: true } });
          return throwError(() => error);
        }

        return refreshAccessToken(http, tokenService).pipe(
          switchMap((newToken) => next(addAuthorizationHeader(req, newToken))),
          catchError(() => {
            tokenService.clear();
            router.navigate(['/login'], { queryParams: { sessionExpired: true } });
            return throwError(() => error);
          }),
        );
      }),
    );
  }

  if (!canRefresh(tokenService)) {
    tokenService.clear();
    router.navigate(['/login'], { queryParams: { sessionExpired: true } });
    return throwError(() => new Error('Session expired'));
  }

  return refreshAccessToken(http, tokenService).pipe(
    switchMap((updatedAccessToken) => next(addAuthorizationHeader(req, updatedAccessToken))),
    catchError((err) => {
      tokenService.clear();
      router.navigate(['/login'], { queryParams: { sessionExpired: true } });
      return throwError(() => err);
    }),
  );
};

/**
 * Lymon account session: the browser attaches the cookie by itself. The pass inside lasts 15
 * minutes, so on a 401 it is renewed once; if the account says the session is over, sign in again.
 */
function sendWithLymonAccount(
  incoming: HttpRequest<unknown>,
  next: HttpHandlerFn,
  tokenService: TokenService,
  account: LymonAccountService,
  router: Router,
) {
  const tenantId = tokenService.getTenantId();
  if (!tenantId && router.url.startsWith('/admin')) {
    // This tab was open with an older session when another one entered with the Lymon account.
    account.enter('changed');
    return throwError(() => new Error('Another session is open'));
  }

  const req = tenantId ? incoming.clone({ setHeaders: { 'X-Tenant-Id': tenantId } }) : incoming;
  return next(req).pipe(
    catchError((error: unknown) => {
      if (!isUnauthorized(error)) return throwError(() => error);
      return account.renew().pipe(
        catchError((renewError: unknown) => {
          if (isUnauthorized(renewError)) {
            tokenService.clear();
            account.signIn();
          }
          return throwError(() => error);
        }),
        switchMap(() => next(req)),
      );
    }),
  );
}

/** Answers that mean this page can't go on (demo ended, other workspace open…): /entrar explains. */
function leaveIfBlocked(
  error: unknown,
  account: LymonAccountService,
  withLymon: boolean,
): Observable<never> {
  const reason =
    error instanceof HttpErrorResponse ? AuthMapper.toLymonBlock(error.error as SessionErrorDto) : null;
  // Their role was taken away: only someone who enters with the Lymon account can use /entrar.
  if (reason === 'NO_ROLE' && !withLymon) return throwError(() => error);
  if (reason) account.enter(reason === 'WORKSPACE_CHANGED' ? 'changed' : undefined);
  return throwError(() => error);
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 401;
}

function addAuthorizationHeader(req: Parameters<HttpInterceptorFn>[0], accessToken: string) {
  return req.clone({
    setHeaders: { Authorization: `Bearer ${accessToken}` },
  });
}

export function refreshAccessToken(http: HttpClient, tokenService: TokenService): Observable<string> {
  if (refreshInFlight$) {
    return refreshInFlight$;
  }

  const currentRefreshToken = tokenService.getRefreshToken();

  if (!currentRefreshToken) {
    return throwError(() => new Error('Refresh token is missing'));
  }

  if (tokenService.getProvider() === 'cognito') {
    refreshInFlight$ = refreshCognitoIdToken(http, currentRefreshToken).pipe(
      map((idToken) => {
        // Cognito keeps the same refresh token until it expires (30 days by default).
        tokenService.store({ accessToken: idToken, refreshToken: currentRefreshToken }, 'cognito');
        return idToken;
      }),
      finalize(() => {
        refreshInFlight$ = null;
      }),
      shareReplay(1),
    );
    return refreshInFlight$;
  }

  const refreshUrl = `${environment.apiUrl}${AUTH_REFRESH_PATH}`;

  refreshInFlight$ = http.post<RefreshResponse>(refreshUrl, { refreshToken: currentRefreshToken }).pipe(
    map((response) => {
      const nextAccessToken = response.data?.accessToken ?? response.accessToken;
      const nextRefreshToken = response.data?.refreshToken ?? response.refreshToken;

      if (!nextAccessToken) {
        throw new Error('Refresh response did not include accessToken');
      }

      tokenService.store({
        accessToken: nextAccessToken,
        refreshToken: nextRefreshToken ?? currentRefreshToken,
      });

      return nextAccessToken;
    }),
    finalize(() => {
      refreshInFlight$ = null;
    }),
    shareReplay(1),
  );

  return refreshInFlight$;
}

/**
 * Cognito refresh tokens are encrypted, so their expiry can't be read here: try, and let a failed
 * refresh end the session. The API's own refresh tokens are JWTs with a readable exp.
 */
function canRefresh(tokenService: TokenService): boolean {
  const refreshToken = tokenService.getRefreshToken();
  if (!refreshToken) return false;
  return tokenService.getProvider() === 'cognito' || !isTokenExpired(refreshToken);
}

function isRefreshRequest(url: string): boolean {
  return url.includes(AUTH_REFRESH_PATH);
}

function isGuestRequest(url: string): boolean {
  return url.includes(`${environment.apiUrl}/guest/`);
}

function isTokenExpired(token: string): boolean {
  const payload = getJwtPayload(token);
  if (!payload?.exp || typeof payload.exp !== 'number') return true;
  return payload.exp <= Math.floor(Date.now() / 1000);
}

function isTokenExpiringSoon(token: string, thresholdSeconds: number): boolean {
  const payload = getJwtPayload(token);

  if (!payload?.exp || typeof payload.exp !== 'number') {
    return true;
  }

  const nowInSeconds = Math.floor(Date.now() / 1000);
  return payload.exp - nowInSeconds <= thresholdSeconds;
}

export function getJwtPayload(token: string): { exp?: number } | null {
  const parts = token.split('.');
  if (parts.length < 2) {
    return null;
  }

  try {
    const payload = decodeBase64Url(parts[1]);
    const parsed: unknown = JSON.parse(payload);

    if (!parsed || typeof parsed !== 'object') {
      return null;
    }

    return parsed as { exp?: number };
  } catch {
    return null;
  }
}

function decodeBase64Url(value: string): string {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  return atob(normalized + padding);
}
