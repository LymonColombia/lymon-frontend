import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, Subject, concat, forkJoin, of } from 'rxjs';
import { catchError, concatMap, finalize, map, switchMap, tap } from 'rxjs/operators';

import { Property } from '@/domain/shared/property/property.model';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { SHIFT_BACKEND_MESSAGES } from '@/domain/tenant/shift/shift-messages.constants';
import { CreateShiftDto, ShiftResponse } from '@/domain/tenant/shift/shift.model';
import { AssignStaffToShiftUseCase } from '@/domain/tenant/shift/use-cases/assign-staff.use-case';
import { CreateShiftUseCase } from '@/domain/tenant/shift/use-cases/create-shift.use-case';
import { GetShiftsUseCase } from '@/domain/tenant/shift/use-cases/get-shifts.use-case';
import { UnassignStaffFromShiftUseCase } from '@/domain/tenant/shift/use-cases/unassign-staff.use-case';
import { Role, StaffMember } from '@/domain/tenant/staff/staff.model';
import { GetRolesUseCase } from '@/domain/tenant/staff/use-cases/get-roles.use-case';
import { GetStaffUseCase } from '@/domain/tenant/staff/use-cases/get-staff.use-case';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { UiIconButtonComponent } from '@/presentation/shared/ui/ui-icon-button/ui-icon-button';
import { UiIconComponent } from '@/presentation/shared/ui/ui-icon/ui-icon';
import { translateHttpError } from '@/presentation/shared/utils/http-error-translator';
import {
  BoardShift,
  DOW,
  DOW_LONG,
  MAX_WEEK_HOURS,
  SHIFT_HOURS,
  SLOTS,
  SLOT_BY_ID,
  SlotId,
  appliesOn,
  cellKey,
  cellsOf,
  dateOf,
  firstName,
  initialsOf,
  isoOf,
  mondayOf,
  parseCellKey,
  shortName,
  toBoardShift,
  todayNumber,
  weekRangeLabel,
} from './shift-board.utils';

interface Person {
  readonly id: string;
  readonly name: string;
  readonly job: string;
  /** Avatar palette, by position in the whole team (`av0`…`av5`). */
  readonly av: string;
}

interface Drag {
  readonly m: string;
  /** Cell the person was dragged from; null when dragged from the team. */
  readonly from: string | null;
}

const COPY_MESSAGE = 'Copiamos los turnos de la semana anterior.';
const HINT_DEFAULT =
  'Arrastra a una persona a un turno. Para moverla, arrastra su nombre a otra casilla; para quitarla, usa la × o suéltala de vuelta en el equipo. En pantallas táctiles, toca + y luego el turno.';
const HINT_READ_ONLY = 'Solo lectura: tu rol puede ver los turnos, pero no cambiarlos.';

/**
 * Turnos: a weekly board per property. People are dragged from the team into a
 * shift (or tapped with + and placed), moved between cells, and dropped back on
 * the team to be removed. Changes show at once and are saved in order behind
 * the scenes; a failed save reloads the week and says why.
 */
@Component({
  selector: 'app-shift-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiButtonComponent, UiIconButtonComponent, UiIconComponent],
  templateUrl: './shift-board.html',
  styleUrl: './shift-board.css',
})
export class ShiftBoardComponent {
  private readonly getProperties = inject(GetPropertiesUseCase);
  private readonly getStaff = inject(GetStaffUseCase);
  private readonly getRoles = inject(GetRolesUseCase);
  private readonly getShifts = inject(GetShiftsUseCase);
  private readonly createShift = inject(CreateShiftUseCase);
  private readonly assignStaff = inject(AssignStaffToShiftUseCase);
  private readonly unassignStaff = inject(UnassignStaffFromShiftUseCase);
  private readonly userSession = inject(UserSessionService);
  private readonly scope = inject(PropertyScopeService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly slots = SLOTS;

  private readonly today = todayNumber();
  private readonly thisMonday = mondayOf(this.today);

  protected readonly properties = signal<Property[]>([]);
  private readonly staff = signal<StaffMember[]>([]);
  private readonly roles = signal<Role[]>([]);
  protected readonly loaded = signal(false);
  private readonly weekLoading = signal(false);

  /** Days from this week's Monday to the Monday on screen. */
  private readonly off = signal(0);
  private readonly propId = signal<string | null>(null);
  /** Person picked with + to place with a tap. */
  protected readonly pick = signal<string | null>(null);
  /** Cell (or `pool`) under the dragged person. */
  protected readonly over = signal<string | null>(null);
  protected readonly dragging = signal(false);
  private readonly dir = signal<'next' | 'prev' | null>(null);
  private readonly anim = signal(0);
  protected readonly toast = signal('');

  /** Stored shifts of the week on screen, for the chosen property. */
  private readonly shifts = signal<BoardShift[]>([]);
  /** Who works each cell; edited at once and then saved. */
  private readonly cells = signal<Record<string, string[]>>({});

  private drag: Drag | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly ops = new Subject<() => Observable<unknown>>();
  private pending = 0;
  private reload$ = new Subject<void>();

  protected readonly canEdit = computed(() => this.userSession.currentUser()?.role !== 'STAFF');

  protected readonly property = computed(() => {
    const list = this.properties();
    // The header picker wins when it points at one property; with "all" the board's own pick applies.
    const scoped = this.scope.selected()?.id;
    return (
      list.find((p) => p.id === scoped) ?? list.find((p) => p.id === this.propId()) ?? list[0] ?? null
    );
  });

  private readonly monday = computed(() => this.thisMonday + this.off());

  protected readonly turEdit = computed(() => this.canEdit() && !!this.property());

  protected readonly rangeLabel = computed(() => weekRangeLabel(this.monday()));

  protected readonly weekLong = computed(() => {
    const p = this.property();
    if (!p) return 'Sin propiedades';
    return `${this.off() === 0 ? 'Esta semana' : 'Semana del ' + this.rangeLabel()} · ${p.name}`;
  });

  protected readonly propChips = computed(() => {
    const current = this.property();
    return this.properties().map((p) => ({ id: p.id, label: p.name, on: current?.id === p.id }));
  });

  private readonly team = computed<Person[]>(() => {
    const roleNames = new Map(this.roles().map((r) => [r.id, r.name]));
    return this.staff().map((m, i) => {
      const name = (m.fullName || m.name || m.email || '').trim() || 'Sin nombre';
      const roleId = m.roleAssignments?.[0]?.roleId;
      return {
        id: m.id,
        name,
        job: (roleId && roleNames.get(roleId)) || 'Miembro del equipo',
        av: `av${i % 6}`,
      };
    });
  });

  private readonly personById = computed(() => new Map(this.team().map((p) => [p.id, p])));

  /** People who can be put on shifts in the chosen property. */
  private readonly crew = computed<Person[]>(() => {
    const p = this.property();
    if (!p) return [];
    const byId = this.personById();
    return this.staff()
      .filter((m) => worksShifts(m, p.id))
      .map((m) => byId.get(m.id))
      .filter((x): x is Person => !!x);
  });

  /** Hours per person and shifts per person per day, in the week on screen. */
  private readonly load = computed(() => {
    const hrs = new Map<string, number>();
    const perDay = new Map<string, number>();
    let covered = 0;
    const cells = this.cells();
    const monday = this.monday();
    for (let d = 0; d < 7; d++) {
      for (const s of SLOTS) {
        const list = cells[cellKey(monday + d, s.id)] ?? [];
        if (list.length) covered++;
        for (const id of list) {
          hrs.set(id, (hrs.get(id) ?? 0) + SHIFT_HOURS);
          perDay.set(`${id}|${d}`, (perDay.get(`${id}|${d}`) ?? 0) + 1);
        }
      }
    }
    return { hrs, perDay, covered };
  });

  protected readonly coverage = computed(() => `${this.load().covered} de 21 turnos cubiertos`);

  protected readonly pickPerson = computed(() => {
    const id = this.pick();
    return id ? (this.personById().get(id) ?? null) : null;
  });

  protected readonly hint = computed(() => {
    if (!this.turEdit()) return HINT_READ_ONLY;
    const p = this.pickPerson();
    return p ? `Ahora toca «+ Asignar a ${firstName(p.name)}» en el turno que quieras.` : HINT_DEFAULT;
  });

  protected readonly days = computed(() => {
    const monday = this.monday();
    return Array.from({ length: 7 }, (_, i) => {
      const day = monday + i;
      const date = dateOf(day);
      return { day, dow: DOW[date.getUTCDay()], dn: String(date.getUTCDate()), today: day === this.today };
    });
  });

  protected readonly people = computed(() => {
    const { hrs } = this.load();
    const edit = this.turEdit();
    const pick = this.pick();
    return this.crew().map((m) => {
      const h = hrs.get(m.id) ?? 0;
      const on = pick === m.id;
      const warn = h > MAX_WEEK_HOURS;
      return {
        ...m,
        ini: initialsOf(m.name),
        hours: `${h} h`,
        warn,
        hTip: warn ? 'Supera la jornada máxima de 42 h semanales' : '',
        on,
        tip: edit ? `Arrastra a ${firstName(m.name)} a un turno` : m.name,
        pickLabel: `${on ? 'Dejar de asignar a ' : 'Asignar a '}${m.name} con un toque`,
      };
    });
  });

  protected readonly rows = computed(() => {
    const p = this.property();
    if (!p) return [];
    const cells = this.cells();
    const { perDay } = this.load();
    const byId = this.personById();
    const edit = this.turEdit();
    const pickM = this.pickPerson();
    const over = this.over();
    const quiet = this.weekLoading();
    return SLOTS.map((s) => ({
      ...s,
      cells: this.days().map((d, i) => {
        const key = cellKey(d.day, s.id);
        const list = cells[key] ?? [];
        const dname = DOW_LONG[dateOf(d.day).getUTCDay()];
        const chips = list
          .map((id) => {
            const m = byId.get(id);
            if (!m) return null;
            const dbl = (perDay.get(`${id}|${i}`) ?? 0) > 1;
            return {
              id,
              av: m.av,
              ini: initialsOf(m.name),
              name: shortName(m.name),
              warn: dbl,
              tip: `${m.name} · ${m.job}${dbl ? ' · Doble turno el ' + dname : ''}`,
              rmLabel: `Quitar a ${m.name} del turno de ${s.label.toLowerCase()} del ${dname}`,
            };
          })
          .filter((c): c is NonNullable<typeof c> => !!c);
        const canPlace = edit && !!pickM && !list.includes(pickM.id);
        return {
          key,
          today: d.today,
          over: over === key,
          chips,
          canPlace,
          placeLabel: pickM ? `+ Asignar a ${firstName(pickM.name)}` : '',
          showGap: !list.length && !canPlace && !quiet,
        };
      }),
    }));
  });

  protected readonly slideCls = computed(() => {
    const n = this.anim();
    return n ? `${this.dir()} ${n % 2 ? 'a' : 'b'}` : '';
  });

  constructor() {
    this.ops
      .pipe(
        concatMap((op) =>
          op().pipe(
            catchError((err: unknown) => {
              this.say(translateHttpError(err, SHIFT_BACKEND_MESSAGES, 'No pudimos guardar el turno. Intenta de nuevo.'));
              return EMPTY;
            }),
            finalize(() => {
              this.pending--;
              if (this.pending === 0) this.reload$.next();
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe();

    this.reload$
      .pipe(
        tap(() => this.weekLoading.set(true)),
        switchMap(() => {
          const p = this.property();
          if (!p) return of<BoardShift[]>([]);
          const monday = this.monday();
          return this.fetchWeek(p.id, monday).pipe(catchError(() => of<BoardShift[]>([])));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((shifts) => {
        this.weekLoading.set(false);
        if (this.pending > 0) return;
        this.shifts.set(shifts);
        this.cells.set(cellsOf(shifts, this.monday()));
      });

    forkJoin({
      properties: this.getProperties.execute().pipe(catchError(() => of<Property[]>([]))),
      staff: this.getStaff.execute().pipe(catchError(() => of<StaffMember[]>([]))),
      roles: this.getRoles.execute().pipe(catchError(() => of<Role[]>([]))),
    })
      .pipe(takeUntilDestroyed())
      .subscribe(({ properties, staff, roles }) => {
        this.properties.set(
          (properties ?? [])
            .map((p) => ({ ...p, id: p.id || (p as Property & { _id?: string })._id || '' }))
            .filter((p) => !!p.id),
        );
        this.staff.set(
          (staff ?? [])
            .map((m) => ({ ...m, id: m.id || (m as StaffMember & { _id?: string; userId?: string })._id || (m as StaffMember & { userId?: string }).userId || '' }))
            .filter((m) => !!m.id),
        );
        this.roles.set(roles ?? []);
        this.loaded.set(true);
        this.reloadWeek();
      });

    // The property can change here or in the header picker; either way the week is fetched again.
    let lastProperty: string | undefined;
    effect(() => {
      const id = this.property()?.id;
      untracked(() => {
        if (lastProperty !== undefined && id !== lastProperty && this.loaded()) {
          this.pick.set(null);
          this.cells.set({});
          this.reloadWeek();
        }
        lastProperty = id;
      });
    });

    this.destroyRef.onDestroy(() => clearTimeout(this.toastTimer));
  }

  // ── Week and property ──────────────────────────────────────────────────────

  protected prevWeek(): void {
    this.goWeek(this.off() - 7);
  }

  protected nextWeek(): void {
    this.goWeek(this.off() + 7);
  }

  protected thisWeek(): void {
    this.goWeek(0);
  }

  private goWeek(off: number): void {
    const cur = this.off();
    if (off === cur) return;
    this.dir.set(off > cur ? 'next' : 'prev');
    this.anim.update((n) => n + 1);
    this.off.set(off);
    this.pick.set(null);
    this.cells.set({});
    this.reloadWeek();
  }

  protected pickProperty(id: string): void {
    if (this.property()?.id === id) return;
    this.propId.set(id);
    this.scope.select(id);
  }

  protected togglePick(id: string): void {
    this.pick.update((cur) => (cur === id ? null : id));
  }

  // ── Drag and drop (same rules as the design) ───────────────────────────────

  protected startDrag(e: DragEvent, id: string, from: string | null): void {
    if (!this.turEdit()) return;
    this.drag = { m: id, from };
    try {
      e.dataTransfer!.effectAllowed = 'move';
      e.dataTransfer!.setData('text/plain', id);
    } catch {
      /* some browsers refuse dataTransfer writes; the drag still works */
    }
    // Changing the DOM during dragstart cancels the drag in some browsers.
    setTimeout(() => this.dragging.set(!!from), 0);
  }

  protected endDrag(): void {
    this.drag = null;
    setTimeout(() => {
      this.over.set(null);
      this.dragging.set(false);
    }, 0);
  }

  protected overCell(e: DragEvent, key: string): void {
    if (!this.turEdit() || !this.drag) return;
    e.preventDefault();
    try {
      e.dataTransfer!.dropEffect = 'move';
    } catch {
      /* ignore */
    }
    if (this.over() !== key) this.over.set(key);
  }

  protected leaveCell(e: DragEvent, key: string): void {
    const t = e.relatedTarget as Node | null;
    const cur = e.currentTarget as HTMLElement | null;
    if (t && cur && cur.contains(t)) return;
    if (this.over() === key) this.over.set(null);
  }

  protected dropCell(e: DragEvent, key: string): void {
    e.preventDefault();
    if (!this.turEdit()) return;
    const d = this.drag;
    this.drag = null;
    if (d) this.assign(d.m, key, d.from);
    else this.over.set(null);
  }

  protected overPool(e: DragEvent): void {
    if (!this.drag || !this.drag.from) return;
    e.preventDefault();
    if (this.over() !== 'pool') this.over.set('pool');
  }

  protected leavePool(e: DragEvent): void {
    const t = e.relatedTarget as Node | null;
    const cur = e.currentTarget as HTMLElement | null;
    if (t && cur && cur.contains(t)) return;
    if (this.over() === 'pool') this.over.set(null);
  }

  protected dropPool(e: DragEvent): void {
    e.preventDefault();
    const d = this.drag;
    this.drag = null;
    if (d && d.from) this.unassign(d.m, d.from);
    this.over.set(null);
    this.dragging.set(false);
  }

  protected place(key: string): void {
    const p = this.pick();
    if (p) this.assign(p, key, null);
  }

  // ── Edits: shown at once, then saved in order ──────────────────────────────

  private assign(mid: string, key: string, from: string | null): void {
    if (from === key) {
      this.over.set(null);
      this.dragging.set(false);
      return;
    }
    const list = this.cells()[key] ?? [];
    if (list.includes(mid)) {
      this.over.set(null);
      this.dragging.set(false);
      const m = this.personById().get(mid);
      this.say(`${m ? firstName(m.name) : 'Esta persona'} ya está en ese turno.`);
      return;
    }
    this.cells.update((cells) => {
      const next = { ...cells, [key]: [...(cells[key] ?? []), mid] };
      if (from) next[from] = (next[from] ?? []).filter((x) => x !== mid);
      return next;
    });
    this.over.set(null);
    this.pick.set(null);
    this.dragging.set(false);

    const propertyId = this.property()?.id;
    if (!propertyId) return;
    this.queue(() => this.saveAdd(propertyId, mid, key));
    if (from) this.queue(() => this.saveRemove(propertyId, mid, from));
  }

  protected unassign(mid: string, key: string): void {
    if (!this.turEdit()) return;
    this.cells.update((cells) => ({ ...cells, [key]: (cells[key] ?? []).filter((x) => x !== mid) }));
    const propertyId = this.property()?.id;
    if (!propertyId) return;
    this.queue(() => this.saveRemove(propertyId, mid, key));
  }

  protected copyWeek(): void {
    const p = this.property();
    if (!p || !this.turEdit()) return;
    const monday = this.monday();
    const before = this.cells();
    this.pick.set(null);
    this.say(COPY_MESSAGE);
    this.pending++;
    this.fetchWeek(p.id, monday - 7)
      .pipe(
        catchError((err: unknown) => {
          this.say(translateHttpError(err, SHIFT_BACKEND_MESSAGES, 'No pudimos copiar la semana anterior.'));
          return EMPTY;
        }),
        finalize(() => {
          this.pending--;
          if (this.pending === 0) this.reload$.next();
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((prevShifts) => {
        if (this.monday() !== monday || this.property()?.id !== p.id) return;
        const prev = cellsOf(prevShifts, monday - 7);
        const next: Record<string, string[]> = {};
        for (let d = 0; d < 7; d++) {
          for (const s of SLOTS) {
            const key = cellKey(monday + d, s.id);
            const want = prev[cellKey(monday - 7 + d, s.id)] ?? [];
            const have = before[key] ?? [];
            next[key] = want.slice();
            for (const id of want) if (!have.includes(id)) this.queue(() => this.saveAdd(p.id, id, key));
            for (const id of have) if (!want.includes(id)) this.queue(() => this.saveRemove(p.id, id, key));
          }
        }
        this.cells.set(next);
      });
  }

  // ── Saving ─────────────────────────────────────────────────────────────────

  private queue(op: () => Observable<unknown>): void {
    this.pending++;
    this.ops.next(op);
  }

  private reloadWeek(): void {
    if (this.pending === 0) this.reload$.next();
  }

  private fetchWeek(propertyId: string, monday: number): Observable<BoardShift[]> {
    return this.getShifts.execute(propertyId, isoOf(monday), isoOf(monday + 6)).pipe(
      map((list) =>
        (list ?? [])
          .map((s) => toBoardShift(s))
          .filter((s): s is BoardShift => !!s)
          .filter((s) => (!s.propertyId || s.propertyId === propertyId) && s.start <= monday + 6 && s.end >= monday),
      ),
    );
  }

  /** Puts a person on a one-day shift for that cell, creating it when needed. */
  private saveAdd(propertyId: string, mid: string, key: string): Observable<unknown> {
    const { day, slot } = parseCellKey(key);
    const own = this.shifts().find(
      (s) =>
        s.propertyId === propertyId && s.start === day && s.end === day && s.slot === slot && appliesOn(s, day),
    );
    if (own) {
      if (own.staff.includes(mid)) return of(null);
      return this.assignStaff.execute(own.id, [mid]).pipe(tap((res) => this.remember(res, own)));
    }
    return this.createDay(propertyId, day, slot, [mid]);
  }

  /**
   * Takes a person off a cell. A stored shift that covers several days (or
   * repeats with no end) is split around that day: the person leaves it and gets
   * a copy of it for the days before (from today on) and the days after.
   */
  private saveRemove(propertyId: string, mid: string, key: string): Observable<unknown> {
    const { day, slot } = parseCellKey(key);
    const holding = this.shifts().filter((s) => s.slot === slot && appliesOn(s, day) && s.staff.includes(mid));
    if (!holding.length) return of(null);
    return concat(
      ...holding.map((s) => {
        const leave = this.unassignStaff
          .execute(s.id, [mid])
          .pipe(tap(() => this.patchShift(s.id, { staff: s.staff.filter((x) => x !== mid) })));
        if (s.start === s.end) return leave;
        const keep: Observable<unknown>[] = [];
        const beforeFrom = Math.max(s.start, this.today);
        if (worksBetween(s, beforeFrom, day - 1)) keep.push(this.createRange(propertyId, beforeFrom, day - 1, s, [mid]));
        if (worksBetween(s, day + 1, s.end)) keep.push(this.createRange(propertyId, day + 1, s.end, s, [mid]));
        return concat(leave, ...keep);
      }),
    );
  }

  private createDay(propertyId: string, day: number, slot: SlotId, staff: string[]): Observable<unknown> {
    const s = SLOT_BY_ID[slot];
    return this.create(propertyId, staff, {
      name: s.label,
      startDate: isoOf(day),
      endDate: isoOf(day),
      startHour: s.start,
      endHour: s.end,
    });
  }

  /** A copy of `base` (name, hours, weekdays) for `from`…`to`; `to` may be open-ended. */
  private createRange(propertyId: string, from: number, to: number, base: BoardShift, staff: string[]): Observable<unknown> {
    return this.create(propertyId, staff, {
      name: base.name || SLOT_BY_ID[base.slot].label,
      startDate: isoOf(from),
      endDate: Number.isFinite(to) ? isoOf(to) : undefined,
      startHour: base.startHour || SLOT_BY_ID[base.slot].start,
      endHour: base.endHour || SLOT_BY_ID[base.slot].end,
      weekdays: base.weekdays ? [...base.weekdays] : undefined,
    });
  }

  private create(
    propertyId: string,
    staff: string[],
    dto: Omit<CreateShiftDto, 'propertyId' | 'staffMemberIds'>,
  ): Observable<unknown> {
    return this.createShift
      .execute({ ...dto, propertyId, staffMemberIds: staff })
      .pipe(
        tap((res) => {
          const made = toBoardShift(unwrap(res));
          if (made) this.shifts.update((list) => [...list, { ...made, propertyId: made.propertyId || propertyId }]);
        }),
      );
  }

  /** Keeps the local copy of a shift in step after assigning to it. */
  private remember(res: unknown, fallback: BoardShift): void {
    const fresh = toBoardShift(unwrap(res));
    if (fresh) this.patchShift(fallback.id, { staff: fresh.staff });
  }

  private patchShift(id: string, patch: Partial<BoardShift>): void {
    this.shifts.update((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  // ── Toast ──────────────────────────────────────────────────────────────────

  private say(msg: string): void {
    this.toast.set(msg);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3200);
  }
}

/** Owners and admins run the place; everyone else assigned to it works shifts. */
function worksShifts(m: StaffMember, propertyId: string): boolean {
  if (m.isOwner || m.role === 'ADMIN') return false;
  return (m.roleAssignments ?? []).some(
    (ra) =>
      ra.scope?.type === 'TENANT' ||
      (ra.scope?.type === 'PROPERTY' &&
        ((ra.scope.resourceIds ?? []).includes(propertyId) ||
          (ra.scope.resources ?? []).some((r) => r.id === propertyId))),
  );
}

/** Whether `shift` is worked on any day from `from` to `to`. */
function worksBetween(shift: BoardShift, from: number, to: number): boolean {
  if (from > to) return false;
  // A week covers every weekday, so checking at most seven days is enough.
  const last = Math.min(to, from + 6);
  for (let d = from; d <= last; d++) if (appliesOn(shift, d)) return true;
  return false;
}

/** Some endpoints wrap the shift in `{ data }`. */
function unwrap(res: unknown): ShiftResponse {
  const r = res as { data?: ShiftResponse } | ShiftResponse | null;
  return ((r && 'data' in r && r.data) || r || {}) as ShiftResponse;
}
