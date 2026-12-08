import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { authText } from '@/presentation/tenant/features/auth/i18n/auth-i18n';
import { LyhostBadgeComponent } from '@/presentation/public/features/landing/pages/lyhost-page/components/lyhost-badge/lyhost-badge';
import { CognitoAuthService } from '@/infrastructure/tenant/services/cognito-auth.service';

/**
 * Entry to the back office. Email and password are asked on the shared Lymon login (Cognito), so
 * this page only sends people there, to sign in or to create their Lymon account.
 */
@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LyhostBadgeComponent],
  templateUrl: './login.html',
  styleUrls: ['../../styles/auth-shell.css', './login.css'],
})
export class LoginComponent {
  private readonly cognito = inject(CognitoAuthService);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;

  readonly t = authText('login');
  readonly isRedirecting = signal(false);
  readonly sessionExpired = signal(this.query.get('sessionExpired') === 'true');
  /** Set by /auth/callback when the round trip to the Lymon login failed. */
  readonly signInFailed = signal(this.query.get('signInFailed') === 'true');

  signIn(): void {
    this.isRedirecting.set(true);
    void this.cognito.signIn();
  }

  signUp(): void {
    this.isRedirecting.set(true);
    void this.cognito.signUp();
  }
}
