import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, distinctUntilChanged, forkJoin, map, Observable, of, switchMap } from 'rxjs';

import { Reservation } from '@/domain/shared/reservation/reservation.model';
import { Unit } from '@/domain/shared/property/property.model';
import { GetReservationsUseCase } from '@/domain/shared/reservation/use-cases/get-reservations.use-case';
import { CheckInReservationUseCase } from '@/domain/shared/reservation/use-cases/check-in-reservation.use-case';
import { CheckOutReservationUseCase } from '@/domain/shared/reservation/use-cases/check-out-reservation.use-case';
import { GetUnitsUseCase } from '@/domain/shared/property/use-cases/get-units.use-case';
import { GetTenantGuestsUseCase } from '@/domain/tenant/tenant-guest/use-cases/get-tenant-guests.use-case';
import { TenantGuest } from '@/domain/tenant/tenant-guest/tenant-guest.model';
import { GetStaffUseCase } from '@/domain/tenant/staff/use-cases/get-staff.use-case';
import { StaffMember } from '@/domain/tenant/staff/staff.model';
import { GetShiftsUseCase } from '@/domain/tenant/shift/use-cases/get-shifts.use-case';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';
import { ToastService } from '@/presentation/tenant/services/toast.service';
import { todayNumber } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';
import {
  SLOTS,
  cellKey,
  cellsOf,
  isoOf,
  toBoardShift,
} from '@/presentation/tenant/features/shifts/pages/shift-board/shift-board.utils';
import { memberId, memberName } from '@/presentation/tenant/features/staff/pages/staff-management/staff-management.utils';
import {
  HomeBooking,
  HomeProperty,
  HomeTab,
  MONTHS_LONG,
  Move,
  MoveKind,
  TILE_STATES,
  TileKind,
  Tile,
  TodoItem,
  buildMoves,
  capitalize,
  channelMix,
  heatDays,
  heatNote,
  heatRows,
  homeTitle,
  monthBookings,
  moveGroup,
  plural,
  pulseItems,
  snapshot,
  staysByGuest,
  tileCounts,
  toHomeBooking,
  todoItems,
  unitGroups,
} from './dashboard.utils';

const RESERVATIONS_LIMIT = 10000;
const TILE_KEY_ORDER: readonly TileKind[] = ['occ', 'arr', 'dep', 'swap', 'clean', 'free'];
const SHIFTS_PER_WEEK = 7 * SLOTS.length;
const MOVE_KINDS: readonly MoveKind[] = ['dep', 'arr'];
/** Placeholder counts, in the shape of each card. */
const SKELETON_PULSE = 5;
const SKELETON_ROWS = 4;
const SKELETON_TILES = 8;
const SKELETON_HEAT = 3;
const SKELETON_TODO = 3;
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

interface ShiftGap {
  id: string;
  gaps: number;
}

/**
 * Inicio, operación: today at the front desk, the units right now, the next two
 * weeks and what is still pending. Follows the property chosen in the header.
 */
@Component({
  selector: 'app-dashboard',
  imports: [UiButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.html',
  styleUrls: ['../../../../styles/skeleton.css', './dashboard.css'],
})
export class DashboardComponent implements OnInit {
  private readonly getReservations = inject(GetReservationsUseCase);
  private readonly checkIn = inject(CheckInReservationUseCase);
  private readonly checkOut = inject(CheckOutReservationUseCase);
  private readonly getUnits = inject(GetUnitsUseCase);
  private readonly getGuests = inject(GetTenantGuestsUseCase);
  private readonly getStaff = inject(GetStaffUseCase);
  private readonly getShifts = inject(GetShiftsUseCase);
  private readonly session = inject(UserSessionService);
  private readonly scope = inject(PropertyScopeService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly today = todayNumber();
  protected readonly title = homeTitle(this.today);
  protected readonly monthName = MONTHS_LONG[new Date().getMonth()];
  protected readonly skeletonPulse = range(SKELETON_PULSE);
  protected readonly skeletonRows = range(SKELETON_ROWS);
  protected readonly skeletonTiles = range(SKELETON_TILES);
  protected readonly skeletonHeat = range(SKELETON_HEAT);
  protected readonly skeletonTodo = range(SKELETON_TODO);

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly tab = signal<HomeTab>('all');
  /** Front-desk groups opened past their cut (`arr`, `dep`) or with the registered ones shown (`arr-done`). */
  private readonly open = signal<ReadonlySet<string>>(new Set());
  /** Check-ins and check-outs on their way to the server. */
  protected readonly busy = signal<ReadonlySet<string>>(new Set());

  private readonly reservations = signal<Reservation[]>([]);
  private readonly guests = signal<TenantGuest[]>([]);
  private readonly me = signal<StaffMember | null>(null);
  private readonly units = signal<ReadonlyMap<string, Unit[]>>(new Map());
  private readonly shiftGaps = signal<ShiftGap[] | null>(null);

  /** Admins see money; staff see the units to prepare instead. */
  protected readonly isAdmin = computed(() => this.session.currentUser()?.role !== 'STAFF');

  private readonly allProperties = computed<HomeProperty[]>(() => {
    const units = this.units();
    return this.scope.properties().map((p) => ({
      id: p.id,
      name: p.name || 'Propiedad sin nombre',
      city: p.city || '',
      units: (units.get(p.id) ?? []).map((u) => ({ id: u.id, name: u.name || 'Unidad' })),
    }));
  });

  protected readonly shown = computed<HomeProperty[]>(() => {
    const id = this.scope.selected()?.id;
    const all = this.allProperties();
    return id ? all.filter((p) => p.id === id) : all;
  });

  /** The properties and each one's units are in, so the page never shows an empty day that is still loading. */
  private readonly ready = computed(() => {
    const units = this.units();
    return this.scope.loaded() && this.scope.properties().every((p) => !p.id || units.has(p.id));
  });
  protected readonly pending = computed(() => this.loading() || !this.ready());

  protected readonly noProps = computed(() => this.scope.loaded() && this.scope.properties().length === 0);
  protected readonly setup = computed(() => this.noProps() && this.isAdmin());

  protected readonly scopeLong = computed(() => {
    const all = this.allProperties();
    if (!all.length) return 'aún no hay propiedades';
    const one = this.scope.selected();
    if (one) return one.city ? `${one.name}, ${one.city}` : one.name;
    return this.isAdmin() ? `todas las propiedades (${all.length})` : `tus ${all.length} propiedades`;
  });

  protected readonly greeting = computed(() => `Hola, ${this.firstName()}. ${capitalize(this.scopeLong())}.`);

  protected readonly firstName = computed(() => {
    const me = this.me();
    const name = me ? memberName(me) : memberName({ email: this.session.currentUser()?.email ?? '' } as StaffMember);
    return name.split(' ')[0];
  });

  private readonly guestNames = computed(() => {
    const names = new Map<string, string>();
    for (const g of this.guests()) names.set(g.id, g.fullName || g.name || g.primaryEmail || g.email || '');
    return names;
  });

  private readonly allBookings = computed<HomeBooking[]>(() => {
    const names = this.guestNames();
    return this.reservations()
      .map((r) => toHomeBooking(r, this.today, names.get(r.guestId) || r.guestName || 'Huésped'))
      .filter((b): b is HomeBooking => !!b);
  });

  private readonly bookings = computed(() => {
    const ids = new Set(this.shown().map((p) => p.id));
    return this.allBookings().filter((b) => ids.has(b.propertyId));
  });

  protected readonly hasBookings = computed(() => this.bookings().length > 0);
  protected readonly multi = computed(() => this.shown().length > 1);

  private readonly snap = computed(() => snapshot(this.shown(), this.bookings()));
  protected readonly groups = computed(() => unitGroups(this.shown(), this.bookings()));
  private readonly counts = computed(() => tileCounts(this.groups()));
  protected readonly unitsCount = computed(() => plural(this.snap().units, 'unidad', 'unidades'));

  protected readonly tileKey = computed(() => {
    const counts = this.counts();
    return TILE_KEY_ORDER.filter((k) => counts[k] > 0 || k === 'occ' || k === 'free').map((k) => ({
      kind: k,
      label: TILE_STATES[k],
      n: counts[k],
    }));
  });

  /** Every stay up to today counts, whatever the header says, to tell who comes back. */
  private readonly stays = computed(() => staysByGuest(this.allBookings()));
  protected readonly allMoves = computed(() => buildMoves(this.bookings(), this.shown(), this.stays()));
  protected readonly moveGroups = computed(() => {
    const tab = this.tab();
    const moves = this.allMoves();
    const open = this.open();
    return MOVE_KINDS.filter((k) => tab === 'all' || tab === k)
      .map((k) => moveGroup(moves, k, open))
      .filter((g) => g.total > 0);
  });

  protected readonly tabs = computed(() => {
    const snap = this.snap();
    return [
      { id: 'all' as const, label: 'Todo', n: this.allMoves().length },
      { id: 'arr' as const, label: 'Llegadas', n: snap.arrivals.length },
      { id: 'dep' as const, label: 'Salidas', n: snap.departures.length },
    ];
  });

  protected readonly noMovesMsg = computed(() => {
    if (!this.allMoves().length) return 'Hoy no hay llegadas ni salidas.';
    return `No hay ${this.tab() === 'arr' ? 'llegadas' : 'salidas'} hoy.`;
  });

  protected readonly days = heatDays(this.today);
  protected readonly heat = computed(() => heatRows(this.shown(), this.bookings(), this.today));
  protected readonly heatNote = computed(() => heatNote(this.heat()[0], this.days, this.today));

  private readonly month = computed(() => monthBookings(this.bookings(), this.today));
  protected readonly mix = computed(() => channelMix(this.month(), this.monthName, this.isAdmin()));

  protected readonly pulse = computed(() => {
    const counts = this.counts();
    return pulseItems(this.snap(), this.month(), this.monthName, counts.swap + counts.clean + counts.dep, this.isAdmin());
  });

  protected readonly todo = computed<TodoItem[]>(() => {
    const unitName = new Map(this.shown().flatMap((p) => p.units.map((u) => [u.id, u.name] as const)));
    const names = new Map(this.shown().map((p) => [p.id, p.name]));
    const gaps = this.shiftGaps();
    return todoItems({
      snap: this.snap(),
      counts: this.counts(),
      moves: this.allMoves(),
      unitName: (id) => unitName.get(id) ?? 'Unidad',
      shiftGaps: gaps && gaps.filter((g) => names.has(g.id)).map((g) => ({ name: names.get(g.id) ?? '', gaps: g.gaps })),
    });
  });

  constructor() {
    this.scope.load();

    // Units are fetched once per property list; the header only filters them.
    toObservable(this.scope.properties)
      .pipe(
        map((list) => list.map((p) => p.id).filter(Boolean)),
        distinctUntilChanged((a, b) => a.join() === b.join()),
        switchMap((ids) => this.fetchUnits(ids)),
        takeUntilDestroyed(),
      )
      .subscribe((units) => this.units.set(units));

    // Shift gaps follow the properties in view.
    toObservable(computed(() => this.shown().map((p) => p.id).join()))
      .pipe(
        distinctUntilChanged(),
        switchMap((key) => this.fetchShiftGaps(key ? key.split(',') : [])),
        takeUntilDestroyed(),
      )
      .subscribe((gaps) => this.shiftGaps.set(gaps));
  }

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      reservations: this.getReservations.execute({ page: 1, limit: RESERVATIONS_LIMIT }).pipe(map((r) => r.reservations ?? [])),
      guests: this.getGuests.execute().pipe(catchError(() => of<TenantGuest[]>([]))),
      staff: this.getStaff.execute().pipe(catchError(() => of<StaffMember[]>([]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ reservations, guests, staff }) => {
          this.reservations.set(reservations);
          this.guests.set(guests ?? []);
          this.me.set(this.findMe(staff ?? []));
          this.loading.set(false);
        },
        error: () => {
          this.error.set('No se pudo cargar el inicio. Intenta de nuevo.');
          this.loading.set(false);
        },
      });
  }

  protected pickTab(tab: HomeTab): void {
    this.tab.set(tab);
  }

  /** Opens or folds a part of the front desk: `arr`, `dep`, `arr-done` or `dep-done`. */
  protected toggle(key: string): void {
    const next = new Set(this.open());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.open.set(next);
  }

  protected act(move: Move): void {
    if (this.busy().has(move.id)) return;
    const arrival = move.kind === 'arr';
    const first = move.guest.replace('Familia ', '').split(' ')[0];
    this.setBusy(move.id, true);
    (arrival ? this.checkIn : this.checkOut)
      .execute(move.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.mark(move.id, arrival);
          this.setBusy(move.id, false);
          this.toast.success(`${arrival ? 'Check-in' : 'Check-out'} de ${first} registrado en ${move.unit}.`);
        },
        error: () => {
          this.setBusy(move.id, false);
          this.toast.error(`No se pudo registrar el ${arrival ? 'check-in' : 'check-out'} de ${first}.`);
        },
      });
  }

  protected openGuest(guestId: string): void {
    if (guestId) void this.router.navigate(['/admin/crm/guests', guestId]);
  }

  protected openTile(tile: Tile): void {
    if (tile.bookingId) void this.router.navigate(['/admin/reservations']);
  }

  protected runTodo(item: TodoItem): void {
    switch (item.action) {
      case 'arr':
      case 'dep':
        this.tab.set(item.action);
        break;
      case 'res':
        void this.router.navigate(['/admin/reservations']);
        break;
      case 'tur':
        void this.router.navigate(['/admin/shifts']);
        break;
      case 'guest':
        this.openGuest(item.target ?? '');
        break;
      default:
        break;
    }
  }

  protected createProperty(): void {
    void this.router.navigate(['/admin/properties']);
  }

  private setBusy(id: string, on: boolean): void {
    const next = new Set(this.busy());
    if (on) next.add(id);
    else next.delete(id);
    this.busy.set(next);
  }

  /** Reflects a check-in or check-out at once, without reloading every reservation. */
  private mark(id: string, arrival: boolean): void {
    const now = new Date().toISOString();
    this.reservations.update((list) =>
      list.map((r) => {
        if (r.id !== id) return r;
        return arrival ? { ...r, checkInActualAt: now } : { ...r, checkOutActualAt: now };
      }),
    );
  }

  private findMe(staff: StaffMember[]): StaffMember | null {
    const user = this.session.currentUser();
    if (!user) return null;
    const email = user.email?.toLowerCase();
    return staff.find((m) => memberId(m) === user.userId || (!!email && m.email?.toLowerCase() === email)) ?? null;
  }

  private fetchUnits(ids: string[]): Observable<ReadonlyMap<string, Unit[]>> {
    if (!ids.length) return of(new Map());
    return forkJoin(ids.map((id) => this.getUnits.execute(id).pipe(catchError(() => of<Unit[]>([]))))).pipe(
      map((lists) => new Map(ids.map((id, i) => [id, lists[i] ?? []]))),
    );
  }

  /** Empty cells of the board in the seven days from today, per property. */
  private fetchShiftGaps(ids: string[]): Observable<ShiftGap[] | null> {
    if (!ids.length) return of([]);
    const from = this.today;
    return forkJoin(
      ids.map((id) =>
        this.getShifts.execute(id, isoOf(from), isoOf(from + 6)).pipe(
          map((list) => {
            const shifts = (list ?? [])
              .map((s) => toBoardShift(s))
              .filter((s): s is NonNullable<typeof s> => !!s && (!s.propertyId || s.propertyId === id));
            const cells = cellsOf(shifts, from);
            let covered = 0;
            for (let day = from; day <= from + 6; day++) {
              for (const slot of SLOTS) if (cells[cellKey(day, slot.id)]?.length) covered++;
            }
            return { id, gaps: SHIFTS_PER_WEEK - covered };
          }),
          catchError(() => of({ id, gaps: 0 })),
        ),
      ),
    ).pipe(catchError(() => of(null)));
  }
}
