import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, firstValueFrom, map } from 'rxjs';
import { TranslocoService } from '@jsverse/transloco';
import { environment } from '@env';
import { TokenService } from '@/infrastructure/tenant/services/token.service';

const PKCE_KEY = 'lymon_pkce';
const FORM_HEADERS = new HttpHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' });

interface TokenResponse {
  id_token: string;
  access_token: string;
  refresh_token?: string;
}

/** Where Cognito sends people back after sign-in; must be one of the app client's callback URLs. */
function redirectUri(): string {
  return `${globalThis.location.origin}/auth/callback`;
}

function randomString(bytes = 32): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCodePoint(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return base64Url(new Uint8Array(digest));
}

/**
 * Trades a Cognito refresh token for a fresh ID token. A plain function (not a method) because the
 * interceptor and the refresh scheduler call it outside an injection context.
 */
export function refreshCognitoIdToken(http: HttpClient, refreshToken: string): Observable<string> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: environment.cognito.clientId,
    refresh_token: refreshToken,
  });
  return http
    .post<TokenResponse>(`${environment.cognito.loginUrl}/oauth2/token`, body.toString(), {
      headers: FORM_HEADERS,
    })
    .pipe(map((res) => res.id_token));
}

/**
 * Sign-in through the shared Lymon login (Cognito hosted pages), with the authorization code flow
 * and PKCE: the browser never sees a client secret, and a stolen code is useless without the
 * verifier kept in this tab's sessionStorage.
 */
@Injectable({ providedIn: 'root' })
export class CognitoAuthService {
  private readonly http = inject(HttpClient);
  private readonly tokenService = inject(TokenService);
  private readonly transloco = inject(TranslocoService);

  /** Leaves the app for the hosted sign-in page. */
  signIn(): Promise<void> {
    return this.redirect('oauth2/authorize');
  }

  /** Leaves the app for the hosted sign-up page; it comes back signed in, like signIn. */
  signUp(): Promise<void> {
    return this.redirect('signup');
  }

  /**
   * Finishes the round trip on /auth/callback: checks the state, swaps the code for tokens and
   * stores them. Throws if the callback isn't one this tab started.
   */
  async completeSignIn(code: string, state: string): Promise<void> {
    const saved = sessionStorage.getItem(PKCE_KEY);
    sessionStorage.removeItem(PKCE_KEY);
    const pkce = saved ? (JSON.parse(saved) as { state: string; verifier: string }) : null;
    if (!pkce || pkce.state !== state) {
      throw new Error('Sign-in was not started from this tab');
    }

    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: environment.cognito.clientId,
      code,
      redirect_uri: redirectUri(),
      code_verifier: pkce.verifier,
    });
    const tokens = await firstValueFrom(
      this.http.post<TokenResponse>(`${environment.cognito.loginUrl}/oauth2/token`, body.toString(), {
        headers: FORM_HEADERS,
      }),
    );
    // The API reads the email from the ID token, so that's the one it gets as Bearer.
    this.tokenService.store(
      { accessToken: tokens.id_token, refreshToken: tokens.refresh_token ?? '' },
      'cognito',
    );
  }

  /** LOCAL_AUTH only: the API's own email+password login, for a local backend without Cognito. */
  async signInLocally(email: string, password: string): Promise<void> {
    const res = await firstValueFrom(
      this.http.post<{ data: { accessToken: string; refreshToken: string } }>(
        `${environment.apiUrl}${environment.auth.endpoint}/login`,
        { email, password },
      ),
    );
    this.tokenService.store(res.data, 'api');
  }

  /** Hosted sign-out URL: ends the Cognito session too, then returns to the app's root. */
  signOutUrl(): string {
    const params = new URLSearchParams({
      client_id: environment.cognito.clientId,
      logout_uri: `${globalThis.location.origin}/`,
    });
    return `${environment.cognito.loginUrl}/logout?${params.toString()}`;
  }

  private async redirect(path: 'oauth2/authorize' | 'signup'): Promise<void> {
    const state = randomString();
    const verifier = randomString(48);
    sessionStorage.setItem(PKCE_KEY, JSON.stringify({ state, verifier }));

    const params = new URLSearchParams({
      client_id: environment.cognito.clientId,
      response_type: 'code',
      scope: 'openid email profile',
      redirect_uri: redirectUri(),
      state,
      code_challenge: await sha256(verifier),
      code_challenge_method: 'S256',
      // Cognito ignores the browser's Accept-Language and shows English unless told otherwise, so
      // the hosted pages get the language the app is showing.
      lang: this.transloco.getActiveLang(),
    });
    this.leaveApp(`${environment.cognito.loginUrl}/${path}?${params.toString()}`);
  }

  /** Full-page navigation out of the app (a method so specs can stub it: jsdom's location can't be). */
  protected leaveApp(url: string): void {
    globalThis.location.assign(url);
  }
}
