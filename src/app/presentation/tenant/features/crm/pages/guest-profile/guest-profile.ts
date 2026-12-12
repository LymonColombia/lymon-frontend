import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { bootstrapEnvelope, bootstrapJournalPlus, bootstrapWhatsapp } from '@ng-icons/bootstrap-icons';

import { CrmGuest } from '@/domain/tenant/crm/crm-guest.model';
import { TenantPageLayoutComponent } from '@/presentation/tenant/layout/tenant-page-layout/tenant-page-layout';
import { PageCrumbService } from '@/presentation/tenant/services/page-crumb.service';
import { GuestProfileNavState } from '@/presentation/tenant/features/crm/guest-profile-nav';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';
import {
  ActivityComposer,
  ActivityFilter,
  ActivityTabComponent,
  isActivityFilter,
} from '@/presentation/tenant/features/crm/pages/guest-profile/components/activity-tab/activity-tab';
import { DocumentsTabComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/documents-tab/documents-tab';
import { ProfileHeaderComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/profile-header/profile-header';
import { StatsTabComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/stats-tab/stats-tab';
import { StaysTabComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/stays-tab/stays-tab';
import { SummaryTabComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/summary-tab/summary-tab';

type ProfileTab = 'summary' | 'stays' | 'activity' | 'stats' | 'documents';

const PROFILE_TABS: ReadonlySet<string> = new Set<ProfileTab>(['summary', 'stays', 'activity', 'stats', 'documents']);
const DEFAULT_TAB: ProfileTab = 'summary';
/** Links from before notes and emails joined the activity timeline still land on their kind. */
const LEGACY_TABS: Record<string, ActivityFilter> = { notes: 'notas', messages: 'correos' };
const TAB_PARAM = 'tab';
const FILTER_PARAM = 'tipo';

const isTab = (value: unknown): value is ProfileTab => typeof value === 'string' && PROFILE_TABS.has(value);
const isGuest = (value: unknown): value is CrmGuest =>
  typeof value === 'object' && value !== null && typeof (value as CrmGuest).id === 'string';

const WHATSAPP_URL = 'https://wa.me/';
const GUESTS_ROUTE = '/admin/crm/guests';
/** Where the guest's card sticks: 16px under the 64px topbar, the same place it starts. */
const SIDE_TOP = 80;
const GUESTS_CRUMB = 'Huéspedes';
const PROFILE_CRUMB = 'Perfil del huésped';

/** A guest's full profile: a persistent column with who they are, and a work area with one tab per job. */
@Component({
  selector: 'app-guest-profile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TenantPageLayoutComponent,
    NgIcon,
    ProfileHeaderComponent,
    SummaryTabComponent,
    StatsTabComponent,
    StaysTabComponent,
    ActivityTabComponent,
    DocumentsTabComponent,
  ],
  providers: [GuestProfileStateService, provideIcons({ bootstrapEnvelope, bootstrapJournalPlus, bootstrapWhatsapp })],
  templateUrl: './guest-profile.html',
  styleUrls: ['../../styles/crm-ui.css', './guest-profile.css'],
})
export class GuestProfileComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly state = inject(GuestProfileStateService);
  private readonly pageCrumb = inject(PageCrumbService);
  private readonly side = viewChild(ProfileHeaderComponent, { read: ElementRef });
  /** The card's sticky top: SIDE_TOP when it fits on screen, negative when it is taller. */
  readonly sideTop = signal(SIDE_TOP);

  /** Only a fresh navigation from the list carries the guest; a reload must fetch it again. */
  private readonly navState = (this.router.currentNavigation()?.extras.state ?? null) as GuestProfileNavState | null;
  /** The list's filters, kept in history so a reload still goes back to them. */
  readonly listQuery: Params | null =
    this.navState?.listQuery ?? (globalThis.history?.state as GuestProfileNavState | null)?.listQuery ?? null;

  readonly tab = signal<ProfileTab>(DEFAULT_TAB);
  /** Which kind of activity the timeline shows; lives in the URL as ?tipo=. */
  readonly activityFilter = signal<ActivityFilter>('todo');
  /** The composer open above the timeline, if any. */
  readonly composer = signal<ActivityComposer | null>(null);

  readonly whatsappUrl = computed(() => {
    const digits = (this.state.guest()?.phone ?? '').replaceAll(/\D/g, '');
    return digits ? `${WHATSAPP_URL}${digits}` : null;
  });

  /** A count shows once its list has loaded, so a tab never says 0 before it knows. */
  readonly tabs = computed(() => [
    { id: 'summary' as ProfileTab, label: 'Resumen', count: null },
    { id: 'stays' as ProfileTab, label: 'Estadías', count: this.state.isBookingsLoading() ? null : this.state.bookings().length },
    { id: 'activity' as ProfileTab, label: 'Actividad', count: null },
    { id: 'stats' as ProfileTab, label: 'Estadísticas', count: null },
    { id: 'documents' as ProfileTab, label: 'Documentos', count: null },
  ]);

  constructor() {
    // the header's trail ends on the guest; until the name loads it says what the page is
    effect(() => {
      const name = this.state.guest()?.name || PROFILE_CRUMB;
      this.pageCrumb.set([{ label: GUESTS_CRUMB, route: GUESTS_ROUTE, queryParams: this.listQuery }, { label: name }]);
    });
    inject(DestroyRef).onDestroy(() => this.pageCrumb.clear());

    // the card changes height as its data loads and tags are added, the screen as the window resizes
    afterRenderEffect((onCleanup) => {
      const el = this.side()?.nativeElement as HTMLElement | undefined;
      if (!el) return;
      // a tall card sticks as far above the screen's bottom as the page runs on below the grid, so the
      // grid's end never has to push it at the bottom of the scroll
      const fit = (): void => {
        const grid = el.parentElement;
        if (!grid) return;
        const below = globalThis.document.documentElement.scrollHeight - (grid.getBoundingClientRect().bottom + globalThis.scrollY);
        this.sideTop.set(Math.min(SIDE_TOP, Math.round(globalThis.innerHeight - el.offsetHeight - below)));
      };
      const observer = new ResizeObserver(fit);
      observer.observe(el);
      globalThis.addEventListener('resize', fit);
      onCleanup(() => {
        observer.disconnect();
        globalThis.removeEventListener('resize', fit);
      });
    });
  }

  ngOnInit(): void {
    const query = this.route.snapshot.queryParamMap;
    const tab = query.get(TAB_PARAM) ?? '';
    const filter = query.get(FILTER_PARAM);
    if (isTab(tab)) this.tab.set(tab);
    if (Object.hasOwn(LEGACY_TABS, tab)) {
      this.tab.set('activity');
      this.activityFilter.set(LEGACY_TABS[tab]);
    } else if (isActivityFilter(filter)) {
      this.activityFilter.set(filter);
    }

    const guestId = this.route.snapshot.paramMap.get('guestId');
    if (!guestId) {
      this.state.notFound.set(true);
      this.state.isGuestLoading.set(false);
      return;
    }
    const known = this.navState?.guest;
    this.state.load(guestId, isGuest(known) ? known : null);
  }

  selectTab(tab: ProfileTab): void {
    this.composer.set(null);
    this.openTab(tab);
  }

  /** The column's note and email actions open the activity tab with that composer on top. */
  compose(kind: ActivityComposer): void {
    this.composer.set(kind);
    this.openTab('activity');
  }

  filterActivity(filter: ActivityFilter): void {
    this.activityFilter.set(filter);
    this.openTab('activity');
  }

  /** The open tab lives in the URL, so a reload or a shared link lands on it. */
  private openTab(tab: ProfileTab): void {
    this.tab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        [TAB_PARAM]: tab === DEFAULT_TAB ? null : tab,
        [FILTER_PARAM]: tab === 'activity' && this.activityFilter() !== 'todo' ? this.activityFilter() : null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
      // keep the list's filters in history for the back link
      state: this.listQuery ? { listQuery: this.listQuery } : undefined,
    });
  }
}
