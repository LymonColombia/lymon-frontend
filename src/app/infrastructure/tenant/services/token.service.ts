import { Injectable, signal } from '@angular/core';
import { AuthTokens } from '@/domain/tenant/auth/auth.model';

const ACCESS_TOKEN_KEY = 'lymon_access_token';
const REFRESH_TOKEN_KEY = 'lymon_refresh_token';
const PROVIDER_KEY = 'lymon_auth_provider';
const TENANT_KEY = 'lymon_tenant_id';

/**
 * Who issued the stored tokens. `cognito` = the shared Lymon login (the access token slot holds
 * Cognito's ID token, the refresh token is opaque). `api` = the API's old email+password login,
 * kept so sessions started before the switch keep working until they expire. `lymon` = the Lymon
 * account: its session is an HttpOnly cookie, so nothing is stored here but this mark.
 */
export type AuthProvider = 'cognito' | 'api' | 'lymon';

const PROVIDERS: readonly (string | null)[] = ['cognito', 'lymon'] satisfies AuthProvider[];

@Injectable({ providedIn: 'root' })
export class TokenService {
  private readonly _isAuthenticated = signal(this.hasStoredToken());
  readonly isAuthenticated = this._isAuthenticated.asReadonly();

  /**
   * The hotel this tab is showing with the Lymon account. Kept in memory because storage is shared:
   * another tab can open a different hotel, or clear everything, and this one still has to tell the
   * API which hotel it is on. Otherwise it could save into the other one.
   */
  private tabTenantId: string | null = this.storedLymonTenant();

  store(tokens: AuthTokens, provider: AuthProvider = 'api'): void {
    localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
    localStorage.setItem(PROVIDER_KEY, provider);
    this.tabTenantId = null;
    this._isAuthenticated.set(true);
  }

  /** Marks this browser as signed in with the Lymon account, showing this hotel. */
  startLymonSession(tenantId: string): void {
    this.clear();
    localStorage.setItem(PROVIDER_KEY, 'lymon');
    localStorage.setItem(TENANT_KEY, tenantId);
    this.tabTenantId = tenantId;
    this._isAuthenticated.set(true);
  }

  getAccessToken(): string | null {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }

  getProvider(): AuthProvider {
    if (this.tabTenantId) return 'lymon';
    const provider = localStorage.getItem(PROVIDER_KEY);
    return PROVIDERS.includes(provider) ? (provider as AuthProvider) : 'api';
  }

  /**
   * Sent to the API as X-Tenant-Id: the tenant picked by someone who belongs to several, or the
   * hotel this tab shows in a Lymon account session.
   */
  getTenantId(): string | null {
    if (this.getProvider() === 'lymon') return this.tabTenantId;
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
    this.tabTenantId = null;
    this._isAuthenticated.set(false);
  }

  private storedLymonTenant(): string | null {
    return localStorage.getItem(PROVIDER_KEY) === 'lymon' ? localStorage.getItem(TENANT_KEY) : null;
  }

  private hasStoredToken(): boolean {
    return !!localStorage.getItem(ACCESS_TOKEN_KEY) || this.getProvider() === 'lymon';
  }
}
