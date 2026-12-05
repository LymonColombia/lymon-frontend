import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { GuestSearchComponent } from '@/presentation/tenant/layout/guest-search/guest-search';
import { NotificationPanelComponent } from '@/presentation/tenant/layout/notification-panel/notification-panel';
import { PropertyScopeComponent } from '@/presentation/tenant/layout/property-scope/property-scope';
import { CrumbStep } from '@/presentation/tenant/services/page-crumb.service';
import { UiIconComponent } from '@/presentation/shared/ui/ui-icon/ui-icon';
import { UiIconButtonComponent } from '@/presentation/shared/ui/ui-icon-button/ui-icon-button';
import {
  UiTheme,
  UiThemeToggleComponent,
} from '@/presentation/shared/ui/ui-theme-toggle/ui-theme-toggle';

/** Header of the admin shell: property picker, where you are, guest search, theme switch and notifications. */
@Component({
  selector: 'app-tenant-topbar',
  imports: [
    GuestSearchComponent,
    NotificationPanelComponent,
    PropertyScopeComponent,
    RouterLink,
    UiIconComponent,
    UiIconButtonComponent,
    UiThemeToggleComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './topbar.html',
  styleUrl: './topbar.css',
})
export class TenantTopbarComponent {
  readonly group = input<string | null>(null);
  /** Where you are after the group; every step but the last links back. */
  readonly steps = input<readonly CrumbStep[]>([]);
  readonly theme = input.required<UiTheme>();
  readonly menuOpen = input(false);
  /** The open view filters by the chosen property (route data `propertyScope`). */
  readonly scoped = input(false);

  readonly menuToggled = output<void>();
  readonly themeToggled = output<void>();
}
