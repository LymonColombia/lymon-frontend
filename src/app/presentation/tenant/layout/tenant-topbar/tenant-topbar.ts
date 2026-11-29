import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  bootstrapBuilding,
  bootstrapCheck2,
  bootstrapChevronDown,
  bootstrapList,
  bootstrapMoon,
  bootstrapPlusLg,
  bootstrapSearch,
  bootstrapSun,
  bootstrapXLg,
} from '@ng-icons/bootstrap-icons';

import { UiMenuComponent } from '@/presentation/shared/ui/ui-menu/ui-menu';
import { UiMenuItemComponent } from '@/presentation/shared/ui/ui-menu/ui-menu-item';
import { NotificationPanelComponent } from '@/presentation/tenant/layout/notification-panel/notification-panel';
import { PROPERTIES_ROUTE, navCrumb } from '@/presentation/tenant/layout/tenant-nav.constants';
import { PROPERTY_SCOPE_ROUTE_DATA, PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';

const ALL_PROPERTIES_LABEL = 'Todas las propiedades';
const NO_PROPERTIES_LABEL = 'Sin propiedades';
/** The typed text fades out for this long before the search clears. */
const SEARCH_CLEAR_MS = 160;
const GUESTS_ROUTE = '/admin/crm/guests';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

@Component({
  selector: 'app-tenant-topbar',
  standalone: true,
  imports: [NgIconComponent, NotificationPanelComponent, UiMenuComponent, UiMenuItemComponent],
  templateUrl: './tenant-topbar.html',
  styleUrl: './tenant-topbar.css',
  providers: [
    provideIcons({
      bootstrapBuilding,
      bootstrapCheck2,
      bootstrapChevronDown,
      bootstrapList,
      bootstrapMoon,
      bootstrapPlusLg,
      bootstrapSearch,
      bootstrapSun,
      bootstrapXLg,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TenantTopbarComponent {
  private readonly router = inject(Router);
  private readonly scopeLabelBox = viewChild<ElementRef<HTMLElement>>('scopeLabelBox');
  private readonly scopeText = viewChild<ElementRef<HTMLElement>>('scopeText');

  readonly dark = input(false);
  readonly themeToggle = output<void>();
  readonly menuOpen = output<void>();

  private readonly scope = inject(PropertyScopeService);
  /** The properties and the chosen one live in the scope service, which the views that filter read. */
  readonly properties = this.scope.properties;
  readonly isLoadingProperties = this.scope.isLoading;
  readonly selectedPropertyId = this.scope.selectedId;
  readonly isScopeOpen = signal(false);

  /** Guest search: Enter opens the guest list filtered by the text. */
  readonly searchTerm = signal('');
  readonly isClearingSearch = signal(false);
  private clearTimer?: ReturnType<typeof setTimeout>;

  readonly scopeLabel = computed(() => {
    const list = this.properties();
    if (list.length === 0) return NO_PROPERTIES_LABEL;
    const id = this.selectedPropertyId();
    return list.find((p) => p.id === id)?.name ?? ALL_PROPERTIES_LABEL;
  });
  readonly scopeCount = computed(() =>
    this.selectedPropertyId() === null && this.properties().length > 0 ? String(this.properties().length) : '',
  );

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  readonly crumb = computed(() => navCrumb(this.url()));

  /** The scope pill shows only where the open view filters by it, so it never promises a filter that is not applied. */
  readonly scopeEnabled = computed(() => {
    this.url();
    let route: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
    while (route?.firstChild) route = route.firstChild;
    return route?.data[PROPERTY_SCOPE_ROUTE_DATA] === true;
  });

  constructor() {
    this.scope.ensureLoaded();
    // Pin the label box to its text's width after each change; the CSS transition eases between widths.
    afterRenderEffect(() => {
      this.scopeLabel();
      this.scopeCount();
      this.isLoadingProperties();
      this.fitScopeLabel();
    });
    // Geist is a web font: measure again once it has loaded, or the first width is the fallback font's.
    afterNextRender(() => void globalThis.document?.fonts?.ready.then(() => this.fitScopeLabel()));
    inject(DestroyRef).onDestroy(() => clearTimeout(this.clearTimer));
  }

  private fitScopeLabel(): void {
    const box = this.scopeLabelBox()?.nativeElement;
    const text = this.scopeText()?.nativeElement;
    if (box && text) box.style.width = `${Math.ceil(text.getBoundingClientRect().width)}px`;
  }

  /** Opens the guest list filtered by the typed text; the topbar search finds guests by name, email or phone. */
  submitSearch(): void {
    const q = this.searchTerm().trim();
    if (!q) return;
    // the list's own search takes the text over, so this box empties instead of echoing it
    this.searchTerm.set('');
    void this.router.navigate([GUESTS_ROUTE], { queryParams: { q } });
  }

  clearSearch(input: HTMLInputElement): void {
    input.focus();
    if (globalThis.matchMedia?.(REDUCED_MOTION_QUERY).matches) {
      this.searchTerm.set('');
      return;
    }
    this.isClearingSearch.set(true);
    clearTimeout(this.clearTimer);
    this.clearTimer = setTimeout(() => {
      this.searchTerm.set('');
      this.isClearingSearch.set(false);
    }, SEARCH_CLEAR_MS);
  }

  closeScope(): void {
    this.isScopeOpen.set(false);
  }

  pickScope(id: string | null): void {
    this.scope.select(id);
    this.closeScope();
  }

  goToNewProperty(): void {
    this.closeScope();
    void this.router.navigateByUrl(PROPERTIES_ROUTE);
  }
}
