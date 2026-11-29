import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  bootstrapBarChart,
  bootstrapCalendar,
  bootstrapChevronDoubleRight,
  bootstrapChevronDown,
  bootstrapGrid,
  bootstrapPeople,
  bootstrapThreeDotsVertical,
} from '@ng-icons/bootstrap-icons';

import { GetTenantProfileUseCase } from '@/domain/tenant/tenant/use-cases/get-tenant-profile.use-case';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { ButtonComponent } from '@/presentation/shared/components/button/button';
import { UiDialogComponent } from '@/presentation/shared/ui/ui-dialog/ui-dialog';
import { UiMenuComponent } from '@/presentation/shared/ui/ui-menu/ui-menu';
import { UiMenuItemComponent } from '@/presentation/shared/ui/ui-menu/ui-menu-item';
import {
  NAV_DIVISIONS,
  NAV_HOME,
  NAV_ICONS,
  PLANS_ROUTE,
  SETTINGS_ROUTE,
  findNavDivision,
} from '@/presentation/tenant/layout/tenant-nav.constants';

/** How long the logo bars take to pinch and spring back when the rail expands. */
const LOGO_KICK_MS = 650;
const LOGO_BARS = [
  { x: 27, y: 6, w: 10 },
  { x: 16, y: 17, w: 32 },
  { x: 12, y: 28, w: 40 },
  { x: 16, y: 39, w: 32 },
  { x: 27, y: 50, w: 10 },
];

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterModule, NgIconComponent, ButtonComponent, UiDialogComponent, UiMenuComponent, UiMenuItemComponent],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
  providers: [
    provideIcons({
      bootstrapBarChart,
      bootstrapCalendar,
      bootstrapChevronDoubleRight,
      bootstrapChevronDown,
      bootstrapGrid,
      bootstrapPeople,
      bootstrapThreeDotsVertical,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'onEscapeKey()',
  },
})
export class SidebarComponent implements OnInit {
  private readonly rail = viewChild<ElementRef<HTMLElement>>('rail');

  private readonly destroyRef = inject(DestroyRef);
  private readonly getTenantProfileUseCase = inject(GetTenantProfileUseCase);
  private readonly userSession = inject(UserSessionService);
  private readonly tokenService = inject(TokenService);
  private readonly router = inject(Router);

  /** Open state of the slide-in rail on small screens, owned by the shell. */
  readonly mobileOpen = input(false);
  readonly closeMobile = output<void>();

  readonly home = NAV_HOME;
  readonly homeIcon = NAV_ICONS.home;
  readonly divisions = NAV_DIVISIONS;
  readonly logoBars = LOGO_BARS;

  readonly isExpanded = signal(false);
  readonly logoKick = signal(false);
  readonly openDivisions = signal<Record<string, boolean>>(
    Object.fromEntries(NAV_DIVISIONS.map((d) => [d.id, true])),
  );
  readonly tenantName = signal('');
  readonly tenantEmail = signal('');
  readonly isProfileMenuOpen = signal(false);
  readonly isLogoutConfirmOpen = signal(false);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  readonly currentDivisionId = computed(() => findNavDivision(this.url())?.id ?? null);
  readonly toggleLabel = computed(() => (this.isExpanded() ? 'Contraer menú' : 'Expandir menú'));

  readonly tenantNameDisplay = computed(() => this.tenantName().trim() || '—');
  readonly tenantEmailDisplay = computed(() => this.tenantEmail().trim() || '—');
  readonly tenantInitials = computed(() => {
    const parts = this.tenantName().trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '—';
    const second = parts.length > 1 ? parts[1].charAt(0) : parts[0].charAt(1);
    return (parts[0].charAt(0) + second).toUpperCase();
  });

  private kickTimer?: ReturnType<typeof setTimeout>;

  isDivisionOpen(id: string): boolean {
    return !!this.openDivisions()[id];
  }

  toggleExpanded(): void {
    if (this.isExpanded()) {
      this.collapse();
      return;
    }
    this.expand();
  }

  toggleDivision(id: string): void {
    const railClosed = !this.isExpanded() && !this.mobileOpen();
    this.openDivisions.update((open) => ({ ...open, [id]: railClosed || !open[id] }));
    if (railClosed) this.expand();
  }

  goToSettings(): void {
    this.isProfileMenuOpen.set(false);
    void this.router.navigateByUrl(SETTINGS_ROUTE);
  }

  goToPlans(): void {
    this.isProfileMenuOpen.set(false);
    void this.router.navigateByUrl(PLANS_ROUTE);
  }

  openLogoutConfirm(): void {
    this.isProfileMenuOpen.set(false);
    this.isLogoutConfirmOpen.set(true);
  }

  closeLogoutConfirm(): void {
    this.isLogoutConfirmOpen.set(false);
  }

  confirmLogout(): void {
    this.closeLogoutConfirm();
    this.tokenService.clear();
    this.userSession.clear();
    void this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  onEscapeKey(): void {
    this.collapse();
    this.closeMobile.emit();
  }

  /** A click outside the rail collapses it (the profile menu closes itself on outside clicks). */
  onDocumentClick(event: MouseEvent): void {
    // composedPath is captured at dispatch, so it still holds targets a handler removed from the DOM
    const rail = this.rail()?.nativeElement;
    if (this.isExpanded() && rail && !event.composedPath().includes(rail)) this.collapse();
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => clearTimeout(this.kickTimer));

    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.collapse();
        this.closeMobile.emit();
        const id = this.currentDivisionId();
        if (id) this.openDivisions.update((open) => ({ ...open, [id]: true }));
      });

    this.getTenantProfileUseCase
      .execute()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.tenantName.set(res.data?.name ?? '');
          this.tenantEmail.set(res.data?.email ?? this.userSession.currentUser()?.email ?? '');
        },
        error: () => {
          this.tenantName.set('');
          this.tenantEmail.set(this.userSession.currentUser()?.email ?? '');
        },
      });
  }

  private expand(): void {
    this.isExpanded.set(true);
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    this.logoKick.set(true);
    clearTimeout(this.kickTimer);
    this.kickTimer = setTimeout(() => this.logoKick.set(false), LOGO_KICK_MS);
  }

  private collapse(): void {
    this.isExpanded.set(false);
    this.isProfileMenuOpen.set(false);
  }
}
