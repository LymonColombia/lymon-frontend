import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { bootstrapEnvelope, bootstrapFileEarmark, bootstrapPlusLg, bootstrapWhatsapp } from '@ng-icons/bootstrap-icons';

import { CrmGuest } from '@/domain/tenant/crm/crm-guest.model';
import { ButtonComponent } from '@/presentation/shared/components/button/button';
import {
  TenantPageActionsDirective,
  TenantPageIconDirective,
  TenantPageLayoutComponent,
  TenantPageMetaDirective,
} from '@/presentation/tenant/layout/tenant-page-layout/tenant-page-layout';
import { StayStatusComponent } from '@/presentation/tenant/features/crm/components/stay-status/stay-status';
import { initials } from '@/presentation/tenant/features/crm/guest-stays';
import { GuestProfileNavState } from '@/presentation/tenant/features/crm/guest-profile-nav';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';
import { MessagesTabComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/messages-tab/messages-tab';
import { NotesTabComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/notes-tab/notes-tab';
import { ProfileHeaderComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/profile-header/profile-header';
import { StatsTabComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/stats-tab/stats-tab';
import { StaysTabComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/stays-tab/stays-tab';
import { SummaryTabComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/summary-tab/summary-tab';

type ProfileTab = 'summary' | 'stats' | 'stays' | 'notes' | 'messages' | 'documents';

const PROFILE_TABS: ReadonlySet<string> = new Set<ProfileTab>(['summary', 'stats', 'stays', 'notes', 'messages', 'documents']);
const DEFAULT_TAB: ProfileTab = 'summary';


const isTab = (value: unknown): value is ProfileTab => typeof value === 'string' && PROFILE_TABS.has(value);
const isGuest = (value: unknown): value is CrmGuest =>
  typeof value === 'object' && value !== null && typeof (value as CrmGuest).id === 'string';

const WHATSAPP_URL = 'https://wa.me/';

/** A guest's full profile: header, key numbers and one tab per kind of information. */
@Component({
  selector: 'app-guest-profile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TenantPageLayoutComponent,
    TenantPageIconDirective,
    TenantPageMetaDirective,
    TenantPageActionsDirective,
    ButtonComponent,
    NgIcon,
    StayStatusComponent,
    ProfileHeaderComponent,
    SummaryTabComponent,
    StatsTabComponent,
    StaysTabComponent,
    NotesTabComponent,
    MessagesTabComponent,
  ],
  providers: [
    GuestProfileStateService,
    provideIcons({ bootstrapEnvelope, bootstrapFileEarmark, bootstrapPlusLg, bootstrapWhatsapp }),
  ],
  templateUrl: './guest-profile.html',
  styleUrls: ['../../styles/crm-ui.css', './guest-profile.css'],
})
export class GuestProfileComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly state = inject(GuestProfileStateService);

  /** Only a fresh navigation from the list carries the guest; a reload must fetch it again. */
  private readonly navState = (this.router.currentNavigation()?.extras.state ?? null) as GuestProfileNavState | null;
  /** The list's filters, kept in history so a reload still goes back to them. */
  readonly listQuery: Params | null =
    this.navState?.listQuery ?? (globalThis.history?.state as GuestProfileNavState | null)?.listQuery ?? null;

  readonly tab = signal<ProfileTab>(DEFAULT_TAB);
  /** Which composer to focus when a header action opens its tab. */
  readonly focusTarget = signal<'notes' | 'messages' | null>(null);

  readonly initials = computed(() => initials(this.state.guest()?.name ?? ''));
  readonly whatsappUrl = computed(() => {
    const digits = (this.state.guest()?.phone ?? '').replaceAll(/\D/g, '');
    return digits ? `${WHATSAPP_URL}${digits}` : null;
  });

  readonly tabs = computed(() => [
    { id: 'summary' as ProfileTab, label: 'Resumen', count: null },
    { id: 'stats' as ProfileTab, label: 'Estadísticas', count: null },
    { id: 'stays' as ProfileTab, label: 'Estadías', count: this.state.bookings().length },
    { id: 'notes' as ProfileTab, label: 'Notas', count: this.state.notes().length },
    { id: 'messages' as ProfileTab, label: 'Mensajes', count: this.state.emails().length },
    { id: 'documents' as ProfileTab, label: 'Documentos', count: null },
  ]);

  ngOnInit(): void {
    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (isTab(tab)) this.tab.set(tab);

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
    this.focusTarget.set(null);
    this.openTab(tab);
  }

  /** "Correo" and "Nueva nota" open their tab with the composer focused. */
  compose(tab: 'notes' | 'messages'): void {
    this.openTab(tab);
    this.focusTarget.set(tab);
  }

  /** The open tab lives in the URL, so a reload or a shared link lands on it. */
  private openTab(tab: ProfileTab): void {
    this.tab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === DEFAULT_TAB ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
      // keep the list's filters in history for the back link
      state: this.listQuery ? { listQuery: this.listQuery } : undefined,
    });
  }
}
