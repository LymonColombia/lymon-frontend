import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';

import { SidebarComponent } from '@/presentation/tenant/layout/sidebar/sidebar';
import { TenantTopbarComponent } from '@/presentation/tenant/layout/topbar/topbar';
import { resolveCrumb } from '@/presentation/tenant/layout/nav.config';
import { PageCrumbService } from '@/presentation/tenant/services/page-crumb.service';
import { PROPERTY_SCOPE_ROUTE_DATA } from '@/presentation/tenant/services/property-scope.service';
import { ThemeService } from '@/presentation/tenant/services/theme.service';

const MOBILE_QUERY = '(max-width: 900px)';

@Component({
  selector: 'app-tenant-shell',
  imports: [RouterOutlet, SidebarComponent, TenantTopbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tenant-shell.html',
  styleUrl: './tenant-shell.css',
  host: {
    class: 'ly-theme',
    '[attr.data-theme]': 'theme()',
    '[class.ly-theme--switching]': 'themeService.switching()',
    '(document:keydown.escape)': 'menuOpen.set(false)',
  },
})
export class TenantShellComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pageCrumb = inject(PageCrumbService);

  protected readonly themeService = inject(ThemeService);

  protected readonly theme = this.themeService.theme;
  protected readonly menuOpen = signal(false);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
      startWith(this.router.url),
    ),
    { requireSync: true },
  );

  /** The sidebar entry for the URL, unless the page wrote a deeper trail; then the group follows its first step. */
  protected readonly crumb = computed(() => {
    const trail = this.pageCrumb.trail();
    if (trail?.length) return { group: resolveCrumb(trail[0].route ?? this.url()).group, steps: trail };
    const { group, label } = resolveCrumb(this.url());
    return { group, steps: label ? [{ label }] : [] };
  });

  /** Whether the open view filters by the chosen property; only then does the header offer the picker. */
  protected readonly scoped = computed(() => {
    this.url(); // re-read the route on every navigation
    let route: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
    while (route?.firstChild) route = route.firstChild;
    return route?.data[PROPERTY_SCOPE_ROUTE_DATA] === true;
  });

  constructor() {
    // The drawer closes after navigating and when the viewport grows past the breakpoint.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.menuOpen.set(false));

    const mobile = globalThis.matchMedia?.(MOBILE_QUERY);
    if (mobile) {
      const onChange = (e: MediaQueryListEvent) => {
        if (!e.matches) this.menuOpen.set(false);
      };
      mobile.addEventListener('change', onChange);
      this.destroyRef.onDestroy(() => mobile.removeEventListener('change', onChange));
    }
  }

  protected toggleMenu(): void {
    this.menuOpen.update((v) => !v);
  }
}
