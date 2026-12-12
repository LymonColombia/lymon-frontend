import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { LoadSessionUseCase } from '@/domain/tenant/auth/use-cases/load-session.use-case';
import { CognitoAuthService } from '@/infrastructure/tenant/services/cognito-auth.service';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { authText } from '@/presentation/tenant/features/auth/i18n/auth-i18n';
import { sessionRoute } from '@/presentation/tenant/features/auth/session-route';

/**
 * Where the Lymon login sends people back (?code=…&state=…). Finishes the sign-in, asks the API
 * who they are, and moves on to the dashboard, onboarding or the tenant picker.
 */
@Component({
  selector: 'app-auth-callback',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="sun sun-a" aria-hidden="true"></span>
    <span class="sun sun-b" aria-hidden="true"></span>
    <div class="loader in" role="status">
      <img src="/images/lyhost-logo-white.svg" alt="LyHost" width="120" height="44" />
      <span class="spinner" aria-hidden="true"></span>
      <p>{{ t().signingIn }}</p>
    </div>
  `,
  styleUrls: ['../../styles/auth-shell.css', './auth-callback.css'],
})
export class AuthCallbackComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly cognito = inject(CognitoAuthService);
  private readonly tokenService = inject(TokenService);
  private readonly loadSession = inject(LoadSessionUseCase);

  readonly t = authText('callback');

  async ngOnInit(): Promise<void> {
    const query = this.route.snapshot.queryParamMap;
    const code = query.get('code');
    const state = query.get('state');
    try {
      // No code: the Lymon login sent back an error (?error=…) or someone opened this URL by hand.
      if (!code || !state) throw new Error('Missing authorization code');
      await this.cognito.completeSignIn(code, state);
      const session = await firstValueFrom(this.loadSession.execute());
      await this.router.navigateByUrl(sessionRoute(session), { replaceUrl: true });
    } catch {
      this.tokenService.clear();
      await this.router.navigate(['/login'], { queryParams: { signInFailed: true }, replaceUrl: true });
    }
  }
}
