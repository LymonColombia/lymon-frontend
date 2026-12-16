import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { authText } from '@/presentation/tenant/features/auth/i18n/auth-i18n';
import { LyhostBadgeComponent } from '@/presentation/public/features/landing/pages/lyhost-page/components/lyhost-badge/lyhost-badge';
import { CognitoAuthService } from '@/infrastructure/tenant/services/cognito-auth.service';
import { environment } from '@env';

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
  private readonly router = inject(Router);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;

  /** LOCAL_AUTH: email+password against the local API instead of the Lymon login. */
  readonly localAuth = environment.localAuth;

  readonly t = authText('login');
  readonly isRedirecting = signal(false);
  readonly sessionExpired = signal(this.query.get('sessionExpired') === 'true');
  /** Set by /auth/callback when the round trip to the Lymon login failed. */
  readonly signInFailed = signal(this.query.get('signInFailed') === 'true');

  signIn(form: HTMLFormElement): void {
    this.isRedirecting.set(true);
    if (!this.localAuth) {
      void this.cognito.signIn();
      return;
    }
    // Both inputs are text, so every entry is a string.
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    this.cognito
      .signInLocally(data['email'], data['password'])
      .then(() => this.router.navigateByUrl('/admin/dashboard'))
      .catch(() => {
        this.signInFailed.set(true);
        this.isRedirecting.set(false);
      });
  }

  signUp(): void {
    this.isRedirecting.set(true);
    void this.cognito.signUp();
  }
}
