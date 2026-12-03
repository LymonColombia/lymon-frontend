import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { AssignStaffToShiftUseCase } from '@/domain/tenant/shift/use-cases/assign-staff.use-case';
import { CreateShiftUseCase } from '@/domain/tenant/shift/use-cases/create-shift.use-case';
import { GetShiftsUseCase } from '@/domain/tenant/shift/use-cases/get-shifts.use-case';
import { UnassignStaffFromShiftUseCase } from '@/domain/tenant/shift/use-cases/unassign-staff.use-case';
import { GetRolesUseCase } from '@/domain/tenant/staff/use-cases/get-roles.use-case';
import { GetStaffUseCase } from '@/domain/tenant/staff/use-cases/get-staff.use-case';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';

import { ShiftBoardComponent } from './shift-board';
import { isoOf, mondayOf, todayNumber } from './shift-board.utils';

const MONDAY = mondayOf(todayNumber());
const TUESDAY = isoOf(MONDAY + 1);

const STAFF = [
  { id: 'owner', email: 'o@x.co', fullName: 'Héctor Díaz', isOwner: true, emailVerified: true },
  {
    id: 'laura',
    email: 'l@x.co',
    fullName: 'Laura Gómez',
    isOwner: false,
    emailVerified: true,
    role: 'STAFF' as const,
    roleAssignments: [{ roleId: 'r1', scope: { type: 'PROPERTY' as const, resourceIds: ['p1'] } }],
  },
  {
    id: 'pedro',
    email: 'p@x.co',
    fullName: 'Pedro Gómez',
    isOwner: false,
    emailVerified: true,
    role: 'STAFF' as const,
    roleAssignments: [{ roleId: 'r1', scope: { type: 'TENANT' as const } }],
  },
];

/** Pedro already works Tuesday morning. */
const SEED = [
  {
    id: 's1',
    name: 'Mañana',
    propertyId: 'p1',
    startDate: TUESDAY,
    endDate: TUESDAY,
    startHour: '06:00',
    endHour: '14:00',
    staffMemberIds: ['pedro'],
  },
];

function dragEvent(type: string): Event {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'dataTransfer', {
    value: { setData: vi.fn(), effectAllowed: '', dropEffect: '' },
  });
  return e;
}

describe('ShiftBoardComponent — drag and drop', () => {
  let fixture: ComponentFixture<ShiftBoardComponent>;
  let el: HTMLElement;
  let create: ReturnType<typeof vi.fn>;
  let assign: ReturnType<typeof vi.fn>;
  let unassign: ReturnType<typeof vi.fn>;
  /** A tiny in-memory backend, so the reload after each save sees the change. */
  let db: (typeof SEED)[number][];

  const tick = async () => {
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
  };
  const cell = (row: number, day: number) =>
    el.querySelectorAll<HTMLElement>('.trow:not(.head)')[row].querySelectorAll<HTMLElement>('.tcell')[day];
  const poolCard = (name: string) =>
    [...el.querySelectorAll<HTMLElement>('.tp')].find((p) => p.textContent?.includes(name))!;
  const chipsIn = (c: HTMLElement) => [...c.querySelectorAll('.tname')].map((n) => n.textContent?.trim());

  async function dragTo(source: HTMLElement, target: HTMLElement) {
    source.dispatchEvent(dragEvent('dragstart'));
    await tick();
    target.dispatchEvent(dragEvent('dragover'));
    fixture.detectChanges();
    target.dispatchEvent(dragEvent('drop'));
    source.dispatchEvent(dragEvent('dragend'));
    await tick();
  }

  beforeEach(async () => {
    db = SEED.map((x) => ({ ...x, staffMemberIds: [...x.staffMemberIds] }));
    let n = 0;
    create = vi.fn().mockImplementation((dto) => {
      const row = { id: `new${++n}`, ...dto };
      db.push(row);
      return of(row);
    });
    assign = vi.fn().mockImplementation((id: string, ids: string[]) => {
      const row = db.find((x) => x.id === id)!;
      row.staffMemberIds = [...row.staffMemberIds, ...ids];
      return of(row);
    });
    unassign = vi.fn().mockImplementation((id: string, ids: string[]) => {
      const row = db.find((x) => x.id === id)!;
      row.staffMemberIds = row.staffMemberIds.filter((x) => !ids.includes(x));
      return of(row);
    });

    await TestBed.configureTestingModule({
      imports: [ShiftBoardComponent],
      providers: [
        { provide: UserSessionService, useValue: { currentUser: signal({ role: 'ADMIN' }) } },
        { provide: GetPropertiesUseCase, useValue: { execute: () => of([{ id: 'p1', name: 'Casa Laureles' }]) } },
        { provide: GetStaffUseCase, useValue: { execute: () => of(STAFF) } },
        { provide: GetRolesUseCase, useValue: { execute: () => of([{ id: 'r1', name: 'Recepcionista', permissions: [] }]) } },
        { provide: GetShiftsUseCase, useValue: { execute: () => of(db.map((x) => ({ ...x }))) } },
        { provide: CreateShiftUseCase, useValue: { execute: create } },
        { provide: AssignStaffToShiftUseCase, useValue: { execute: assign } },
        { provide: UnassignStaffFromShiftUseCase, useValue: { execute: unassign } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ShiftBoardComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await tick();
  });

  it('lists only the people who work shifts in the property, with their hours', () => {
    const names = [...el.querySelectorAll('.tp-txt b')].map((b) => b.textContent);
    expect(names).toEqual(['Laura Gómez', 'Pedro Gómez']);
    expect(poolCard('Pedro').querySelector('.tp-h')?.textContent).toBe('8 h');
    expect(poolCard('Laura').querySelector('.tp-txt span')?.textContent).toBe('Recepcionista');
    expect(el.querySelector('.pill')?.textContent).toBe('1 de 21 turnos cubiertos');
  });

  it('drops a person from the team into an empty shift and saves a one-day shift', async () => {
    const target = cell(1, 2);
    expect(target.querySelector('.tgap')).not.toBeNull();

    await dragTo(poolCard('Laura'), target);

    expect(chipsIn(cell(1, 2))).toEqual(['Laura G.']);
    expect(cell(1, 2).querySelector('.tgap')).toBeNull();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Tarde',
        propertyId: 'p1',
        startDate: isoOf(MONDAY + 2),
        endDate: isoOf(MONDAY + 2),
        startHour: '14:00',
        endHour: '22:00',
        staffMemberIds: ['laura'],
      }),
    );
  });

  it('highlights the cell under the pointer while dragging', async () => {
    poolCard('Laura').dispatchEvent(dragEvent('dragstart'));
    await tick();
    cell(0, 3).dispatchEvent(dragEvent('dragover'));
    fixture.detectChanges();
    expect(cell(0, 3).classList).toContain('over');
  });

  it('adds to the shift that already exists for that cell', async () => {
    await dragTo(poolCard('Laura'), cell(0, 1));
    expect(chipsIn(cell(0, 1))).toEqual(['Pedro G.', 'Laura G.']);
    expect(assign).toHaveBeenCalledWith('s1', ['laura']);
    expect(create).not.toHaveBeenCalled();
  });

  it('moves a person by dragging their chip to another cell', async () => {
    const chip = cell(0, 1).querySelector<HTMLElement>('.tchip')!;
    chip.dispatchEvent(dragEvent('dragstart'));
    await tick();
    expect(el.querySelector('.tdrop-note')?.textContent).toBe('Suelta aquí para quitar del turno');

    cell(2, 4).dispatchEvent(dragEvent('dragover'));
    cell(2, 4).dispatchEvent(dragEvent('drop'));
    chip.dispatchEvent(dragEvent('dragend'));
    await tick();

    expect(chipsIn(cell(0, 1))).toEqual([]);
    expect(chipsIn(cell(2, 4))).toEqual(['Pedro G.']);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Noche', staffMemberIds: ['pedro'] }));
    expect(unassign).toHaveBeenCalledWith('s1', ['pedro']);
    expect(el.querySelector('.tdrop-note')).toBeNull();
  });

  it('removes a person when their chip is dropped back on the team', async () => {
    const pool = el.querySelector<HTMLElement>('.tpool')!;
    const chip = cell(0, 1).querySelector<HTMLElement>('.tchip')!;
    chip.dispatchEvent(dragEvent('dragstart'));
    await tick();
    pool.dispatchEvent(dragEvent('dragover'));
    fixture.detectChanges();
    expect(pool.classList).toContain('drop');

    pool.dispatchEvent(dragEvent('drop'));
    chip.dispatchEvent(dragEvent('dragend'));
    await tick();

    expect(chipsIn(cell(0, 1))).toEqual([]);
    expect(pool.classList).not.toContain('drop');
    expect(unassign).toHaveBeenCalledWith('s1', ['pedro']);
  });

  it('does not let the team take a person dragged from the team', async () => {
    const pool = el.querySelector<HTMLElement>('.tpool')!;
    poolCard('Laura').dispatchEvent(dragEvent('dragstart'));
    await tick();
    const over = dragEvent('dragover');
    pool.dispatchEvent(over);
    fixture.detectChanges();
    expect(over.defaultPrevented).toBe(false);
    expect(pool.classList).not.toContain('drop');
  });

  it('warns instead of adding someone twice to the same shift', async () => {
    await dragTo(poolCard('Pedro'), cell(0, 1));
    expect(chipsIn(cell(0, 1))).toEqual(['Pedro G.']);
    expect(el.querySelector('.toast')?.textContent).toBe('Pedro ya está en ese turno.');
    expect(assign).not.toHaveBeenCalled();
  });

  it('removes a person with the ×', async () => {
    cell(0, 1).querySelector<HTMLButtonElement>('.tx')!.click();
    fixture.detectChanges();
    expect(chipsIn(cell(0, 1))).toEqual([]);
    expect(unassign).toHaveBeenCalledWith('s1', ['pedro']);
  });

  it('places a person with a tap on + and then on the shift', async () => {
    poolCard('Laura').querySelector<HTMLButtonElement>('.tp-pick')!.click();
    fixture.detectChanges();
    expect(el.querySelector('.thint')?.textContent).toContain('Ahora toca «+ Asignar a Laura»');
    const places = el.querySelectorAll<HTMLButtonElement>('.tplace');
    expect(places.length).toBe(21);

    cell(2, 0).querySelector<HTMLButtonElement>('.tplace')!.click();
    fixture.detectChanges();

    expect(chipsIn(cell(2, 0))).toEqual(['Laura G.']);
    expect(el.querySelectorAll('.tplace').length).toBe(0);
  });

  it('copies the previous week into this one', async () => {
    const lastWed = isoOf(MONDAY - 5);
    db.push({ id: 'old', name: 'Tarde', propertyId: 'p1', startDate: lastWed, endDate: lastWed, startHour: '14:00', endHour: '22:00', staffMemberIds: ['laura'] });

    [...el.querySelectorAll<HTMLElement>('app-ui-button')].find((b) => b.textContent?.includes('Copiar semana anterior'))!.click();
    await tick();

    expect(el.querySelector('.toast')?.textContent).toBe('Copiamos los turnos de la semana anterior.');
    expect(chipsIn(cell(1, 2))).toEqual(['Laura G.']);
    expect(chipsIn(cell(0, 1))).toEqual([]);
    expect(unassign).toHaveBeenCalledWith('s1', ['pedro']);
  });

  it('splits a shift that spans several days when one day is removed', async () => {
    const start = isoOf(MONDAY + 7);
    const end = isoOf(MONDAY + 9);
    db.push({ id: 'range', name: 'Noche', propertyId: 'p1', startDate: start, endDate: end, startHour: '22:00', endHour: '06:00', staffMemberIds: ['laura'] });
    [...el.querySelectorAll<HTMLElement>('app-ui-icon-button')].find((b) => b.textContent !== null && b.querySelector('button')?.getAttribute('aria-label') === 'Semana siguiente')!.querySelector('button')!.click();
    await tick();
    expect(chipsIn(cell(2, 0))).toEqual(['Laura G.']);
    expect(chipsIn(cell(2, 2))).toEqual(['Laura G.']);

    cell(2, 1).querySelector<HTMLButtonElement>('.tx')!.click();
    await tick();

    expect(unassign).toHaveBeenCalledWith('range', ['laura']);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ startDate: isoOf(MONDAY + 9), endDate: isoOf(MONDAY + 9), startHour: '22:00', staffMemberIds: ['laura'] }));
    expect(chipsIn(cell(2, 0))).toEqual(['Laura G.']);
    expect(chipsIn(cell(2, 1))).toEqual([]);
    expect(chipsIn(cell(2, 2))).toEqual(['Laura G.']);
  });

  it('splits an open-ended weekday shift and keeps its weekdays and no end', async () => {
    const start = isoOf(MONDAY + 7);
    db.push({ id: 'rep', name: 'Recepción', propertyId: 'p1', startDate: start, endDate: null as unknown as string, startHour: '06:00', endHour: '14:00', staffMemberIds: ['laura'], weekdays: [1, 3] } as (typeof SEED)[number]);
    el.querySelector<HTMLButtonElement>('app-ui-icon-button:nth-of-type(2) button')!.click();
    await tick();
    expect(chipsIn(cell(0, 0))).toEqual(['Laura G.']);
    expect(chipsIn(cell(0, 1))).toEqual([]);
    expect(chipsIn(cell(0, 2))).toEqual(['Laura G.']);

    cell(0, 0).querySelector<HTMLButtonElement>('.tx')!.click();
    await tick();

    expect(unassign).toHaveBeenCalledWith('rep', ['laura']);
    expect(create).toHaveBeenCalledTimes(1);
    const dto = create.mock.calls[0][0];
    expect(dto).toMatchObject({ name: 'Recepción', startDate: isoOf(MONDAY + 8), startHour: '06:00', weekdays: [1, 3], staffMemberIds: ['laura'] });
    expect(dto.endDate).toBeUndefined();
    expect(chipsIn(cell(0, 0))).toEqual([]);
    expect(chipsIn(cell(0, 2))).toEqual(['Laura G.']);
  });

  it('marks a double shift on the same day', async () => {
    await dragTo(poolCard('Pedro'), cell(2, 1));
    const chips = [...el.querySelectorAll<HTMLElement>('.tchip')].filter((c) => c.textContent?.includes('Pedro'));
    expect(chips.length).toBe(2);
    expect(chips.every((c) => c.classList.contains('warn'))).toBe(true);
    expect(poolCard('Pedro').querySelector('.tp-h')?.textContent).toBe('16 h');
  });
});

describe('ShiftBoardComponent — read only', () => {
  it('shows the board without drag handles for staff', async () => {
    await TestBed.configureTestingModule({
      imports: [ShiftBoardComponent],
      providers: [
        { provide: UserSessionService, useValue: { currentUser: signal({ role: 'STAFF' }) } },
        { provide: GetPropertiesUseCase, useValue: { execute: () => of([{ id: 'p1', name: 'Casa Laureles' }]) } },
        { provide: GetStaffUseCase, useValue: { execute: () => of(STAFF) } },
        { provide: GetRolesUseCase, useValue: { execute: () => of([]) } },
        { provide: GetShiftsUseCase, useValue: { execute: () => of(SEED) } },
        { provide: CreateShiftUseCase, useValue: { execute: vi.fn() } },
        { provide: AssignStaffToShiftUseCase, useValue: { execute: vi.fn() } },
        { provide: UnassignStaffFromShiftUseCase, useValue: { execute: vi.fn() } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ShiftBoardComponent);
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.thint')?.textContent).toBe('Solo lectura: tu rol puede ver los turnos, pero no cambiarlos.');
    expect(el.querySelector('.tp')?.getAttribute('draggable')).toBe('false');
    expect(el.querySelector('.tp-pick')).toBeNull();
    expect(el.querySelector('.tx')).toBeNull();
    expect(el.textContent).not.toContain('Copiar semana anterior');
  });
});
