import { Injectable, signal } from '@angular/core';
import { AuthTokens } from '@/domain/tenant/auth/auth.model';

const ACCESS_TOKEN_KEY = 'lymon_access_token';
const REFRESH_TOKEN_KEY = 'lymon_refresh_token';
const PROVIDER_KEY = 'lymon_auth_provider';
const TENANT_KEY = 'lymon_tenant_id';

/**
 * Who issued the stored tokens. `cognito` = the shared Lymon login (the access token slot holds
 * Cognito's ID token, the refresh token is opaque). `api` = the API's old email+password login,
 * kept so sessions started before the switch keep working until they expire.
 */
export type AuthProvider = 'cognito' | 'api';

@Injectable({ providedIn: 'root' })
export class TokenService {
  private readonly _isAuthenticated = signal(this.hasStoredToken());
  readonly isAuthenticated = this._isAuthenticated.asReadonly();

  store(tokens: AuthTokens, provider: AuthProvider = 'api'): void {
    localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
    localStorage.setItem(PROVIDER_KEY, provider);
    this._isAuthenticated.set(true);
  }

  getAccessToken(): string | null {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }

  getProvider(): AuthProvider {
    return localStorage.getItem(PROVIDER_KEY) === 'cognito' ? 'cognito' : 'api';
  }

  /** The tenant picked by someone who belongs to several; sent to the API as X-Tenant-Id. */
  getTenantId(): string | null {
    return localStorage.getItem(TENANT_KEY);
  }

  setTenantId(tenantId: string): void {
    localStorage.setItem(TENANT_KEY, tenantId);
  }

  clear(): void {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(PROVIDER_KEY);
    localStorage.removeItem(TENANT_KEY);
    this._isAuthenticated.set(false);
  }

  private hasStoredToken(): boolean {
    return !!localStorage.getItem(ACCESS_TOKEN_KEY);
  }
}
