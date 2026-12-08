import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TenantChoice } from '@/domain/tenant/auth/auth.model';
import { LoadSessionUseCase } from '@/domain/tenant/auth/use-cases/load-session.use-case';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { authText } from '@/presentation/tenant/features/auth/i18n/auth-i18n';
import { sessionRoute } from '@/presentation/tenant/features/auth/session-route';

/** For people whose Lymon account belongs to several tenants: they pick the one to work in. */
@Component({
  selector: 'app-select-tenant',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './select-tenant.html',
  styleUrls: ['../../styles/auth-shell.css', './select-tenant.css'],
})
export class SelectTenantComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly tokenService = inject(TokenService);
  private readonly loadSession = inject(LoadSessionUseCase);

  readonly t = authText('selectTenant');
  readonly tenants = signal<TenantChoice[]>([]);
  readonly status = signal<'loading' | 'ready' | 'error'>('loading');

  ngOnInit(): void {
    this.load();
  }

  /** The API lists the tenants in its answer; anyone who doesn't need to choose moves on. */
  load(): void {
    this.status.set('loading');
    this.loadSession.execute().subscribe({
      next: (session) => {
        if (session.kind === 'chooseTenant') {
          this.tenants.set(session.tenants);
          this.status.set('ready');
        } else {
          void this.router.navigateByUrl(sessionRoute(session), { replaceUrl: true });
        }
      },
      error: () => this.status.set('error'),
    });
  }

  choose(tenant: TenantChoice): void {
    this.tokenService.setTenantId(tenant.id);
    this.load();
  }
}
