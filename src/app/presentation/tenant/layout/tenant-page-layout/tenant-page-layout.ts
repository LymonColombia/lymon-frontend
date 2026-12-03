import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  computed,
  contentChild,
  input,
} from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { bootstrapChevronLeft } from '@ng-icons/bootstrap-icons';

import {
  BreadcrumbComponent,
  BreadcrumbItem,
} from '@/presentation/shared/components/breadcrumb/breadcrumb';

@Directive({
  selector: '[appTenantPageMeta]',
  standalone: true,
})
export class TenantPageMetaDirective {}

@Directive({
  selector: '[appTenantPageActions]',
  standalone: true,
})
export class TenantPageActionsDirective {}

@Directive({
  selector: '[appTenantPageIcon]',
  standalone: true,
})
export class TenantPageIconDirective {}

@Component({
  selector: 'app-tenant-page-layout',
  standalone: true,
  host: {
    '[attr.title]': 'null',
  },
  imports: [
    RouterLink,
    BreadcrumbComponent,
    NgIcon,
  ],
  providers: [provideIcons({ bootstrapChevronLeft })],
  templateUrl: './tenant-page-layout.html',
  styleUrl: './tenant-page-layout.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TenantPageLayoutComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly iconName = input<string | null>(null);
  readonly breadcrumbItems = input<readonly BreadcrumbItem[]>([]);
  readonly backLink = input<string | null>(null);
  readonly backLabel = input<string>('Volver');
  /** Query params for the back link, so a list comes back with its filters. */
  readonly backQueryParams = input<Params | null>(null);

  private readonly metaSlot = contentChild(TenantPageMetaDirective);
  private readonly actionsSlot = contentChild(TenantPageActionsDirective);
  private readonly iconSlot = contentChild(TenantPageIconDirective);

  readonly hasMeta = computed(() => Boolean(this.metaSlot()));
  readonly hasActions = computed(() => Boolean(this.actionsSlot()));
  readonly hasRightContent = computed(() => this.hasMeta() || this.hasActions());
  readonly hasCustomIcon = computed(() => Boolean(this.iconSlot()));
}
