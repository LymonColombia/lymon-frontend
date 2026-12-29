import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, map, of } from 'rxjs';

import { normalizePlanType } from '@/domain/shared/plan/plan.model';
import { Reservation } from '@/domain/shared/reservation/reservation.model';
import { GetReservationsUseCase } from '@/domain/shared/reservation/use-cases/get-reservations.use-case';
import { CrmGuest } from '@/domain/tenant/crm/crm-guest.model';
import { GetCrmGuestsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guests.use-case';
import { TenantGuest } from '@/domain/tenant/tenant-guest/tenant-guest.model';
import { GetTenantGuestsUseCase } from '@/domain/tenant/tenant-guest/use-cases/get-tenant-guests.use-case';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { UiAvatarComponent } from '@/presentation/shared/ui/ui-avatar/ui-avatar';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';
import { todayNumber } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';
import {
  Fact,
  LOYALTY_BUCKETS,
  ReportProperty,
  ReportSort,
  ReportStay,
  channelShares,
  guestRows,
  inWindow,
  propertyShares,
  reportSummary,
  reportsUnlocked,
  tagRows,
  toReportStay,
  topGuests,
} from './guest-report.utils';

const RESERVATIONS_LIMIT = 10000;
/** `?orden=estadias` ranks by stays; spend is the default and stays out of the URL. */
const SORT_PARAM = 'orden';
const SORT_IN_URL: Readonly<Record<ReportSort, string | null>> = { paid: null, stays: 'estadias' };
const SKELETON_FIGURES = 4;
const SKELETON_ROWS = 6;

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/**
 * The guest report: who the guests of the last twelve months are, how many come back,
 * what they spend and how they book. Follows the property chosen in the header.
 */
@Component({
  selector: 'app-guest-report',
  imports: [UiAvatarComponent, UiButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './guest-report.html',
  styleUrls: ['../../../../styles/skeleton.css', './guest-report.css'],
})
export class GuestReportComponent implements OnInit {
  private readonly getReservations = inject(GetReservationsUseCase);
  private readonly getGuests = inject(GetTenantGuestsUseCase);
  private readonly getCrmGuests = inject(GetCrmGuestsUseCase);
  private readonly session = inject(UserSessionService);
  private readonly scope = inject(PropertyScopeService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  private readonly today = todayNumber();

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly sort = signal<ReportSort>(this.sortFromUrl(this.route.snapshot.queryParamMap.get(SORT_PARAM)));

  protected readonly skeletonFigures = range(SKELETON_FIGURES);
  protected readonly skeletonRows = range(SKELETON_ROWS);
  protected readonly skeletonBuckets = range(LOYALTY_BUCKETS);

  private readonly reservations = signal<Reservation[]>([]);
  private readonly guests = signal<TenantGuest[]>([]);
  private readonly crmGuests = signal<CrmGuest[]>([]);

  protected readonly unlocked = computed(() => reportsUnlocked(normalizePlanType(this.session.currentUser()?.planType)));

  /** Staff see stays and nights, never money. */
  protected readonly seesMoney = computed(() => this.session.currentUser()?.role !== 'STAFF');
  protected readonly sortBy = computed<ReportSort>(() => (this.seesMoney() ? this.sort() : 'stays'));
  protected readonly sortOptions: readonly { id: ReportSort; label: string }[] = [
    { id: 'paid' as const, label: 'Por gasto' },
    { id: 'stays' as const, label: 'Por estadías' },
  ];

  private readonly allProperties = computed<ReportProperty[]>(() =>
    this.scope.properties().map((p) => ({ id: p.id, name: p.name || 'Propiedad sin nombre' })),
  );

  protected readonly shown = computed<ReportProperty[]>(() => {
    const id = this.scope.selected()?.id;
    const all = this.allProperties();
    return id ? all.filter((p) => p.id === id) : all;
  });

  protected readonly scopeLong = computed(() => {
    const all = this.allProperties();
    if (!all.length) return 'Aún no hay propiedades';
    const one = this.scope.selected();
    if (one) return one.city ? `${one.name}, ${one.city}` : one.name;
    if (all.length === 1) return all[0].name;
    return this.seesMoney() ? `Todas las propiedades (${all.length})` : `Tus ${all.length} propiedades`;
  });

  private readonly names = computed(() => {
    const names = new Map<string, string>();
    for (const g of this.guests()) names.set(g.id, g.fullName || g.name || g.primaryEmail || g.email || '');
    for (const g of this.crmGuests()) if (g.id && !names.get(g.id)) names.set(g.id, g.name || g.email || '');
    return names;
  });

  private readonly tags = computed(() => {
    const tags = new Map<string, string[]>();
    for (const g of this.crmGuests()) if (g.id && g.tags?.length) tags.set(g.id, g.tags);
    return tags;
  });

  private readonly stays = computed<ReportStay[]>(() => {
    const names = this.names();
    const ids = new Set(this.shown().map((p) => p.id));
    const stays = this.reservations()
      .filter((r) => ids.has(r.propertyId))
      .map((r) => toReportStay(r, names.get(r.guestId) || r.guestName || ''))
      .filter((s): s is ReportStay => !!s);
    return inWindow(stays, this.today);
  });

  private readonly rows = computed(() => guestRows(this.stays(), this.today, this.tags()));

  protected readonly hasData = computed(() => this.rows().length > 0);
  protected readonly summary = computed(() => reportSummary(this.rows(), this.stays(), this.seesMoney()));
  /** What the ranking holds, said by how it is sorted: `Los 10 que más gastaron`, the count set apart. */
  protected readonly topSub = computed<Fact>(() => {
    const n = this.top().length;
    const paid = this.sortBy() === 'paid';
    if (n === 1) return { figure: '', text: paid ? 'El que más gastó' : 'El de más estadías' };
    return { figure: String(n), text: paid ? 'que más gastaron' : 'con más estadías' };
  });
  protected readonly topTitle = computed(() =>
    this.sortBy() === 'paid' ? 'Mejores huéspedes por gasto' : 'Huéspedes que más vuelven',
  );
  protected readonly top = computed(() => topGuests(this.rows(), this.sortBy(), this.today, this.seesMoney()));
  protected readonly channels = computed(() => channelShares(this.stays()));
  protected readonly multi = computed(() => this.shown().length > 1);
  protected readonly byProperty = computed(() => propertyShares(this.shown(), this.stays()));
  protected readonly tagList = computed(() => tagRows(this.rows(), this.seesMoney()));

  constructor() {
    this.scope.load();

    effect(() => {
      const queryParams = { [SORT_PARAM]: SORT_IN_URL[this.sort()] };
      untracked(() => {
        void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
      });
    });
  }

  ngOnInit(): void {
    if (this.unlocked()) this.load();
    else this.loading.set(false);
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      reservations: this.getReservations.execute({ page: 1, limit: RESERVATIONS_LIMIT }).pipe(map((r) => r.reservations ?? [])),
      guests: this.getGuests.execute().pipe(catchError(() => of<TenantGuest[]>([]))),
      crm: this.getCrmGuests.execute().pipe(catchError(() => of<CrmGuest[]>([]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ reservations, guests, crm }) => {
          this.reservations.set(reservations);
          this.guests.set(guests);
          this.crmGuests.set(crm);
          this.loading.set(false);
        },
        error: () => {
          this.error.set('No se pudo cargar el reporte. Intenta de nuevo.');
          this.loading.set(false);
        },
      });
  }

  private sortFromUrl(value: string | null): ReportSort {
    return value === SORT_IN_URL.stays ? 'stays' : 'paid';
  }

  protected pickSort(sort: ReportSort): void {
    this.sort.set(sort);
  }

  protected openGuest(id: string): void {
    if (id) void this.router.navigate(['/admin/crm/guests', id]);
  }

  protected seePlans(): void {
    void this.router.navigate(['/admin/plans']);
  }
}
