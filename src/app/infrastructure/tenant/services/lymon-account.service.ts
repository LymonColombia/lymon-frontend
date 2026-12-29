import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, finalize, map, shareReplay } from 'rxjs';
import { environment } from '@env';

const API = `${environment.lymonAccountUrl}/api`;

/** GET /me on the Lymon account: the part LyHost shows. */
interface MeDto {
  email: string;
  given_name: string | null;
  family_name: string | null;
  memberships: unknown[];
}

export interface LymonProfile {
  name: string;
  email: string;
  /** How many workspaces this person belongs to. */
  workspaces: number;
}

/**
 * The Lymon account (account.lymon.com.co): it signs people in, and holds their profile and
 * workspaces. Its session is an HttpOnly cookie, so LyHost only asks it to renew the pass and
 * sends people there for everything else.
 */
@Injectable({ providedIn: 'root' })
export class LymonAccountService {
  private readonly http = inject(HttpClient);
  private renewing$: Observable<void> | null = null;

  /** Renews the 15-minute pass. Answers 401 when the session is over. */
  renew(): Observable<void> {
    this.renewing$ ??= this.http
      .post<void>(`${API}/session/refresh`, null, { withCredentials: true })
      .pipe(
        finalize(() => (this.renewing$ = null)),
        shareReplay(1),
      );
    return this.renewing$;
  }

  profile(): Observable<LymonProfile> {
    return this.http.get<MeDto>(`${API}/me`, { withCredentials: true }).pipe(
      map((me) => ({
        name: [me.given_name, me.family_name].filter(Boolean).join(' '),
        email: me.email,
        workspaces: me.memberships.length,
      })),
    );
  }

  signIn(): void {
    this.leaveApp(this.withReturn('/login'));
  }

  signOut(): void {
    this.leaveApp(this.withReturn('/logout'));
  }

  openWorkspaces(): void {
    this.leaveApp(`${environment.lymonAccountUrl}/account/workspaces`);
  }

  /** In another tab, so nobody loses what they were doing. */
  openAccount(): void {
    globalThis.open(`${environment.lymonAccountUrl}/account`, '_blank', 'noopener');
  }

  /**
   * Opens the hotel of the current workspace. A full page load on purpose: nothing of the hotel
   * shown until now may stay in memory.
   */
  enter(why?: 'changed'): void {
    this.leaveApp(why ? `/entrar?${why}=true` : '/entrar');
  }

  private withReturn(path: string): string {
    const back = new URLSearchParams({ redirect_uri: `${globalThis.location.origin}/entrar` });
    return `${environment.lymonAccountUrl}${path}?${back.toString()}`;
  }

  /** Full-page navigation (a method so specs can stub it: jsdom's location can't be). */
  protected leaveApp(url: string): void {
    globalThis.location.assign(url);
  }
}
