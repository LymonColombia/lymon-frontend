import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { LymonBlock, SessionState } from '@/domain/tenant/auth/auth.model';
import { LoadSessionUseCase } from '@/domain/tenant/auth/use-cases/load-session.use-case';
import { isUnauthorized } from '@/infrastructure/tenant/interceptors/auth.interceptor';
import { LymonAccountService } from '@/infrastructure/tenant/services/lymon-account.service';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { authText } from '@/presentation/tenant/features/auth/i18n/auth-i18n';

type Blocked = Exclude<LymonBlock, 'USE_LYMON_ACCOUNT'> | 'NO_ROLE' | 'ERROR';

/** What helps in each case. Everything else is solved by trying again. */
const ACTIONS: Partial<Record<Blocked, 'workspaces' | 'contact' | 'continue'>> = {
  WORKSPACE_REQUIRED: 'workspaces',
  PRODUCT_NOT_ENABLED: 'contact',
  HOTEL_NOT_LINKED: 'contact',
  WORKSPACE_CHANGED: 'continue',
};

/**
 * Where the Lymon account sends people: already signed in, with a workspace open. Opens its hotel,
 * or explains why it can't. Never sends anyone back to sign in unless the account itself says the
 * session is over; otherwise the two sites could bounce them forever.
 */
@Component({
  selector: 'app-enter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './enter.html',
  styleUrls: ['../../styles/auth-shell.css', '../auth-callback/auth-callback.css', './enter.css'],
})
export class EnterComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly tokenService = inject(TokenService);
  private readonly loadSession = inject(LoadSessionUseCase);
  protected readonly account = inject(LymonAccountService);
  private readonly changed =
    inject(ActivatedRoute).snapshot.queryParamMap.get('changed') === 'true';

  readonly t = authText('enter');
  /** null while entering. */
  readonly blocked = signal<Blocked | null>(this.changed ? 'WORKSPACE_CHANGED' : null);
  readonly action = computed(() => ACTIONS[this.blocked() ?? 'ERROR'] ?? 'retry');

  ngOnInit(): void {
    if (!this.changed) void this.enter();
  }

  /** @param renew ask for a new pass first: the current one may predate a new role or product. */
  async enter(renew = false): Promise<void> {
    this.blocked.set(null);
    // Tokens of an older sign-in would win over the account's cookie.
    this.tokenService.clear();
    try {
      if (renew) await this.renewPass();
      this.open(await this.session());
    } catch (error) {
      if (error instanceof SignedOut) this.account.signIn();
      else this.blocked.set('ERROR');
    }
  }

  private open(session: SessionState): void {
    if (session.kind === 'ready') {
      if (session.user.hasAccess === false) {
        this.blocked.set('NO_ROLE');
        return;
      }
      this.tokenService.startLymonSession(session.user.tenantId);
      void this.router.navigateByUrl('/admin/dashboard', { replaceUrl: true });
      return;
    }
    const reason = session.kind === 'blocked' ? session.reason : 'USE_LYMON_ACCOUNT';
    this.blocked.set(reason === 'USE_LYMON_ACCOUNT' ? 'ERROR' : reason);
  }

  private async session(): Promise<SessionState> {
    try {
      return await firstValueFrom(this.loadSession.execute());
    } catch (error) {
      if (!isUnauthorized(error)) throw error;
    }
    await this.renewPass();
    return firstValueFrom(this.loadSession.execute());
  }

  private async renewPass(): Promise<void> {
    try {
      await firstValueFrom(this.account.renew());
    } catch (error) {
      throw isUnauthorized(error) ? new SignedOut() : error;
    }
  }
}

class SignedOut extends Error {}
