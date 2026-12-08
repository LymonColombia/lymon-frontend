import { inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, map, shareReplay, switchMap, throwError } from 'rxjs';
import { environment } from '@env';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { refreshCognitoIdToken } from '@/infrastructure/tenant/services/cognito-auth.service';

const REFRESH_THRESHOLD_SECONDS = 60;
const AUTH_REFRESH_PATH = `${environment.auth.endpoint}/refresh`;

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

  const tokenService = inject(TokenService);
  // Someone in several tenants picked one (select-tenant page): the API scopes every call to it.
  const tenantId = tokenService.getTenantId();
  const req = tenantId ? incoming.clone({ setHeaders: { 'X-Tenant-Id': tenantId } }) : incoming;
  const http = inject(HttpClient);
  const router = inject(Router);
  const accessToken = tokenService.getAccessToken();

  if (!accessToken || isRefreshRequest(req.url)) {
    return next(req);
  }

  if (!isTokenExpiringSoon(accessToken, REFRESH_THRESHOLD_SECONDS)) {
    return next(addAuthorizationHeader(req, accessToken)).pipe(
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
