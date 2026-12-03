import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { UiIconComponent } from '@/presentation/shared/ui/ui-icon/ui-icon';
import { UiMenuItemComponent } from '@/presentation/shared/ui/ui-menu/ui-menu-item';
import { UiMenuComponent } from '@/presentation/shared/ui/ui-menu/ui-menu';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';

/** Header picker for the property the admin is working on: one, or all of them. */
@Component({
  selector: 'app-property-scope',
  imports: [UiIconComponent, UiMenuComponent, UiMenuItemComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './property-scope.html',
  styleUrl: './property-scope.css',
})
export class PropertyScopeComponent {
  private readonly router = inject(Router);
  private readonly session = inject(UserSessionService);
  protected readonly scope = inject(PropertyScopeService);

  protected readonly open = signal(false);

  protected readonly count = computed(() => this.scope.properties().length);
  protected readonly label = computed(() => {
    if (this.count() === 0) return 'Sin propiedades';
    return this.scope.selected()?.name ?? 'Todas las propiedades';
  });
  protected readonly canAdd = computed(() => this.session.currentUser()?.role !== 'STAFF');

  constructor() {
    this.scope.load();
  }

  protected pick(id: string | null): void {
    this.scope.select(id);
  }

  protected addProperty(): void {
    void this.router.navigate(['/admin/properties']);
  }
}
