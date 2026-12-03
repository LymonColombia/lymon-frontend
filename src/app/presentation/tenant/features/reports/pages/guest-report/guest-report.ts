import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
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
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';
import { todayNumber } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';
import {
  ReportProperty,
  ReportSort,
  ReportStay,
  channelShares,
  guestRows,
  inWindow,
  leadByChannel,
  propertyShares,
  reportKpis,
  reportsUnlocked,
  sharesText,
  tagRows,
  toReportStay,
  topGuests,
} from './guest-report.utils';

const RESERVATIONS_LIMIT = 10000;

/**
 * Reportes · Huéspedes: who the guests of the last twelve months are, how many come
 * back, what they spend and how they book. Follows the property chosen in the header.
 */
@Component({
  selector: 'app-guest-report',
  imports: [UiButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './guest-report.html',
  styleUrl: './guest-report.css',
})
export class GuestReportComponent implements OnInit {
  private readonly getReservations = inject(GetReservationsUseCase);
  private readonly getGuests = inject(GetTenantGuestsUseCase);
  private readonly getCrmGuests = inject(GetCrmGuestsUseCase);
  private readonly session = inject(UserSessionService);
  private readonly scope = inject(PropertyScopeService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly today = todayNumber();

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly sort = signal<ReportSort>('paid');

  private readonly reservations = signal<Reservation[]>([]);
  private readonly guests = signal<TenantGuest[]>([]);
  private readonly crmGuests = signal<CrmGuest[]>([]);

  protected readonly unlocked = computed(() => reportsUnlocked(normalizePlanType(this.session.currentUser()?.planType)));

  /** Staff see stays and nights, never money. */
  protected readonly seesMoney = computed(() => this.session.currentUser()?.role !== 'STAFF');
  protected readonly sortBy = computed<ReportSort>(() => (this.seesMoney() ? this.sort() : 'stays'));
  protected readonly sortOptions = [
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
    if (!all.length) return 'aún no hay propiedades';
    const one = this.scope.selected();
    if (one) return one.city ? `${one.name}, ${one.city}` : one.name;
    return this.seesMoney() ? `todas las propiedades (${all.length})` : `tus ${all.length} propiedades`;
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
      .map((r) => toReportStay(r, names.get(r.guestId) || r.guestName || 'Huésped'))
      .filter((s): s is ReportStay => !!s);
    return inWindow(stays, this.today);
  });

  private readonly rows = computed(() => guestRows(this.stays(), this.today, this.tags()));

  protected readonly hasData = computed(() => this.rows().length > 0);
  protected readonly kpis = computed(() => reportKpis(this.rows(), this.stays(), this.seesMoney()));
  protected readonly topTitle = computed(() =>
    this.sortBy() === 'paid' ? 'Mejores huéspedes por gasto' : 'Huéspedes que más vuelven',
  );
  protected readonly top = computed(() => topGuests(this.rows(), this.sortBy(), this.today, this.seesMoney()));
  protected readonly channels = computed(() => channelShares(this.stays()));
  protected readonly channelsText = computed(() => sharesText(this.channels()));
  protected readonly multi = computed(() => this.shown().length > 1);
  protected readonly byProperty = computed(() => propertyShares(this.shown(), this.stays()));
  protected readonly leads = computed(() => leadByChannel(this.stays()));
  protected readonly tagList = computed(() => tagRows(this.rows(), this.seesMoney()));

  constructor() {
    this.scope.load();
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
          this.guests.set(guests ?? []);
          this.crmGuests.set(crm ?? []);
          this.loading.set(false);
        },
        error: () => {
          this.error.set('No se pudo cargar el reporte. Intenta de nuevo.');
          this.loading.set(false);
        },
      });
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
