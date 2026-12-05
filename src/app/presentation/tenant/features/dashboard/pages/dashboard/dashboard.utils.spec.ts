import { describe, expect, it } from 'vitest';

import { Reservation } from '@/domain/shared/reservation/reservation.model';
import { dayNumber } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';
import {
  HomeBooking,
  HomeProperty,
  buildMoves,
  channelMix,
  heatDays,
  heatLevel,
  heatStats,
  heatRows,
  homeTitle,
  listNames,
  MOVES_VISIBLE,
  monthBookings,
  moveGroup,
  pulseItems,
  snapshot,
  staysByGuest,
  tileCounts,
  toHomeBooking,
  todoItems,
  unitGroups,
} from './dashboard.utils';
import { money } from '@/presentation/tenant/utils/format';
import { homeChannel } from '@/presentation/tenant/utils/channel';

// Monday 16 Nov 2026, the prototype's "today".
const TODAY = dayNumber('2026-11-16');

const props: HomeProperty[] = [
  { id: 'p1', name: 'Casa Laureles', city: 'Medellín', units: [{ id: 'u1', name: 'Hab. 101' }, { id: 'u2', name: 'Hab. 102' }, { id: 'u3', name: 'Hab. 103' }] },
  { id: 'p2', name: 'Hostal Centro', city: 'Medellín', units: [{ id: 'u4', name: 'Cama 10' }] },
];

function booking(over: Partial<HomeBooking>): HomeBooking {
  return {
    id: 'b',
    propertyId: 'p1',
    unitId: 'u1',
    guestId: 'g',
    guest: 'Ana Ruiz',
    channel: 'ly',
    start: 0,
    nights: 2,
    pax: 2,
    total: 1_000_000,
    checkedIn: false,
    checkedOut: false,
    ...over,
  };
}

function reservation(over: Partial<Reservation>): Reservation {
  return {
    id: 'r1',
    tenantId: 't',
    propertyId: 'p1',
    unitId: 'u1',
    guestId: 'g1',
    checkIn: '2026-11-16',
    checkOut: '2026-11-18',
    nights: 2,
    source: 'BOOKING',
    status: 'confirmed',
    guestsCount: 2,
    pricePerNight: 100,
    totalPrice: 200,
    createdAt: '',
    updatedAt: '',
    ...over,
  };
}

describe('dashboard utils', () => {
  it('formats money, names and the title like the design', () => {
    expect(money(68_080_000)).toBe('$ 68.080.000');
    expect(listNames(['Ana', 'Luis', 'Marta'])).toBe('Ana, Luis y Marta');
    expect(listNames(['Ana'])).toBe('Ana');
    expect(listNames(['Ana', 'Luis', 'Marta', 'Sara', 'Iván'], 3)).toBe('Ana, Luis, Marta y 2 más');
    expect(listNames(['Ana', 'Luis', 'Marta'], 3)).toBe('Ana, Luis y Marta');
    expect(homeTitle(TODAY)).toBe('Lunes 16 de noviembre');
  });

  it('turns a reservation into a stay seen from today', () => {
    const b = toHomeBooking(reservation({ checkIn: '2026-11-14', status: 'active' }), TODAY, 'Ana');
    expect(b).toMatchObject({ start: -2, nights: 4, channel: 'bk', checkedIn: true, checkedOut: false });
  });

  it('keeps the bookings the team typed in apart from direct ones', () => {
    expect(homeChannel('MANUAL')).toBe('mn');
    expect(homeChannel('DIRECT')).toBe('ly');
    expect(homeChannel('AIRBNB')).toBe('ab');
    expect(homeChannel('VRBO')).toBe('ot');
    expect(toHomeBooking(reservation({ source: 'manual' }), TODAY, 'Ana')?.channel).toBe('mn');
  });

  it('drops cancelled stays and ones without a unit or dates', () => {
    expect(toHomeBooking(reservation({ status: 'cancelled' }), TODAY, 'Ana')).toBeNull();
    expect(toHomeBooking(reservation({ unitId: '' }), TODAY, 'Ana')).toBeNull();
    expect(toHomeBooking(reservation({ checkOut: '2026-11-16' }), TODAY, 'Ana')).toBeNull();
  });

  it('counts tonight, arrivals, departures and guests in the house', () => {
    const list = [
      booking({ id: 'a', unitId: 'u1', start: 0, checkedIn: true, pax: 2 }),
      booking({ id: 'b', unitId: 'u2', start: -3, nights: 3, pax: 1 }),
      booking({ id: 'c', unitId: 'u3', start: -1, nights: 4, pax: 3 }),
    ];
    const snap = snapshot(props, list);
    expect(snap.units).toBe(4);
    expect(snap.occupied).toBe(2);
    expect(snap.occupancy).toBe(50);
    expect(snap.arrivals).toHaveLength(1);
    expect(snap.departures).toHaveLength(1);
    expect(snap.arrivalsDone).toBe(1);
    expect(snap.paxIn).toBe(6);
    expect(snap.unitsIn).toBe(3);
  });

  it('gives each unit the state the design describes', () => {
    const list = [
      booking({ id: 'stay', unitId: 'u1', start: -1, nights: 3 }),
      booking({ id: 'out', unitId: 'u2', start: -2, nights: 2, guest: 'Luis' }),
      booking({ id: 'in', unitId: 'u2', start: 0, guest: 'Marta' }),
      booking({ id: 'gone', unitId: 'u3', start: -2, nights: 2, checkedOut: true }),
    ];
    const groups = unitGroups(props, list);
    expect(groups[0].tiles.map((t) => t.kind)).toEqual(['occ', 'swap', 'clean']);
    expect(groups[0].tiles[1].tip).toBe('Hab. 102: sale y llega, Luis sale y Marta llega');
    expect(groups[1].tiles[0]).toMatchObject({ kind: 'free', bookingId: null });
    expect(tileCounts(groups)).toEqual({ occ: 1, arr: 0, dep: 0, swap: 1, clean: 1, free: 1 });
  });

  it('lists departures before arrivals and marks returning guests', () => {
    const list = [
      booking({ id: 'in', guestId: 'g1', guest: 'Ana', start: 0 }),
      booking({ id: 'out', guestId: 'g2', guest: 'Luis', start: -2, nights: 2 }),
    ];
    const stays = staysByGuest([...list, booking({ id: 'old', guestId: 'g1', start: -60 })]);
    const moves = buildMoves(list, props, stays);
    expect(moves.map((m) => m.kind)).toEqual(['dep', 'arr']);
    expect(moves[1].back).toBe('Vuelve, 2.ª estadía');
    expect(moves[0]).toMatchObject({ place: 'Hab. 101, Casa Laureles', stay: '2 noches, 2 huéspedes' });
  });

  it('does not count a stay that ends today or overlaps as an earlier visit', () => {
    const list = [
      booking({ id: 'in', guestId: 'g1', start: 0 }),
      booking({ id: 'move', guestId: 'g1', unitId: 'u2', start: -3, nights: 3 }),
      booking({ id: 'old', guestId: 'g2', start: -10, nights: 2 }),
    ];
    const stays = staysByGuest(list);
    expect(stays.get('g1')).toBeUndefined();
    expect(stays.get('g2')).toBe(1);
  });

  it('puts the pending moves first, cuts them and folds the registered ones', () => {
    const count = MOVES_VISIBLE + 2;
    const list = Array.from({ length: count }, (_, i) => booking({ id: `a${i}`, guestId: `g${i}`, start: 0, checkedIn: i < 1 }));
    const moves = buildMoves(list, props, new Map());

    const closed = moveGroup(moves, 'arr', new Set());
    expect(closed).toMatchObject({ title: 'Llegadas', when: 'desde las 3:00 p. m.', total: count, extra: 1, cut: MOVES_VISIBLE, pending: MOVES_VISIBLE, expanded: false, done: 1, doneOpen: false });
    expect(closed.rows).toHaveLength(MOVES_VISIBLE);
    expect(closed.rows.some((m) => m.done)).toBe(false);

    const open = moveGroup(moves, 'arr', new Set(['arr', 'arr-done']));
    expect(open.rows).toHaveLength(count);
    expect(open.rows.at(-1)?.id).toBe('a0');
    expect(open).toMatchObject({ expanded: true, doneOpen: true });
  });

  it('builds the heat map with a total row when there is more than one property', () => {
    const list = [booking({ unitId: 'u1', start: 0, nights: 1 }), booking({ id: 'x', unitId: 'u4', propertyId: 'p2', start: 0, nights: 2 })];
    const rows = heatRows(props, list, TODAY);
    expect(rows.map((r) => r.label)).toEqual(['Todas', 'Casa Laureles', 'Hostal Centro']);
    expect(rows[0].cells[0].value).toBe(50);
    expect(rows[0].cells[1].value).toBe(25);
    expect(heatLevel(0)).toBe(0);
    expect(heatLevel(83)).toBe(5);
    expect(heatLevel(56)).toBe(3);

    const days = heatDays(TODAY);
    expect(days[0]).toMatchObject({ dow: 'lun', dn: 16, today: true });
    expect(days[4].weekend).toBe(true);
    expect(heatStats(rows[0], days, TODAY)).toEqual([
      { label: 'Esta noche', value: '50 %', sub: 'de ocupación' },
      { label: 'La noche más floja', value: '0 %', sub: 'mié 18 nov' },
      { label: 'Viernes y sábado', value: '0 %', sub: 'en promedio' },
    ]);
  });

  it('splits this month by channel, with money only for admins', () => {
    const list = [
      booking({ id: 'a', channel: 'ly', total: 1_000_000 }),
      booking({ id: 'b', channel: 'bk', total: 2_000_000 }),
      booking({ id: 'c', channel: 'ab', total: 1_000_000, start: 30 }),
    ];
    const month = monthBookings(list, TODAY);
    expect(month).toHaveLength(2);

    const admin = channelMix(month, 'noviembre', true);
    expect(admin.rows.map((r) => r.name)).toEqual(['LyHost directa', 'Airbnb', 'Booking.com']);
    expect(admin.rows.map((r) => r.cells)).toEqual([
      ['1 (50 %)', '$ 1.000.000', 'Sin comisión'],
      ['0 (0 %)', '$ 0', '$ 0'],
      ['1 (50 %)', '$ 2.000.000', '$ 300.000'],
    ]);
    expect(admin.save).toContain('$ 150.000');

    const staff = channelMix(month, 'noviembre', false);
    expect(staff.head).toEqual(['Reservas']);
    expect(staff.save).toBe('5 de cada 10 reservas de noviembre llegaron directo, sin comisión de canal.');
  });

  it('shows the manual channel only when some booking came through it, without commission', () => {
    const month = monthBookings([booking({ id: 'm', channel: 'mn', total: 500_000 })], TODAY);
    const mix = channelMix(month, 'noviembre', true);
    expect(mix.rows.find((r) => r.channel === 'mn')?.cells).toEqual(['1 (100 %)', '$ 500.000', 'Sin comisión']);
    expect(mix.rows.find((r) => r.channel === 'mn')?.share).toBe(1);
    expect(channelMix([], 'noviembre', true).rows.some((r) => r.channel === 'mn')).toBe(false);
  });

  it('collects the pending items in the design order', () => {
    const list = [
      booking({ id: 'in', guestId: 'g1', guest: 'Ana', start: 0 }),
      booking({ id: 'out', unitId: 'u2', start: -2, nights: 2 }),
    ];
    const stays = new Map([['g1', 3]]);
    const groups = unitGroups(props, list);
    const items = todoItems({
      snap: snapshot(props, list),
      counts: tileCounts(groups),
      moves: buildMoves(list, props, stays),
      unitName: (id) => (id === 'u2' ? 'Hab. 102' : 'Unidad'),
      shiftGaps: [{ name: 'Casa Laureles', gaps: 4 }],
    });
    expect(items.map((i) => i.title)).toEqual([
      '1 llegada sin check-in',
      '1 salida por registrar',
      '1 unidad por preparar hoy',
      '4 turnos sin cubrir esta semana',
      '1 huésped vuelve hoy',
    ]);
    expect(items[0]).toMatchObject({ sub: 'Desde las 3:00 p. m.', people: ['Ana'], hint: 'Ana' });
    expect(items[1]).toMatchObject({ sub: 'Hasta la 1:00 p. m.', hint: 'Hab. 102' });
    expect(items[2].sub).toBe('Limpieza antes de las 3:00 p. m.');
    expect(items[3].sub).toBe('Casa Laureles: 4');
    expect(items[4]).toMatchObject({ action: 'guest', target: 'g1', actionLabel: 'Ver perfil' });
  });

  it('sends several returning guests to the arrivals instead of one profile', () => {
    const list = [
      booking({ id: 'a', guestId: 'g1', guest: 'Ana', start: 0 }),
      booking({ id: 'b', guestId: 'g2', guest: 'Luis', unitId: 'u2', start: 0 }),
    ];
    const items = todoItems({
      snap: snapshot(props, list),
      counts: tileCounts(unitGroups(props, list)),
      moves: buildMoves(list, props, new Map([['g1', 1], ['g2', 2]])),
      unitName: () => 'Unidad',
      shiftGaps: null,
    });
    expect(items.at(-1)).toMatchObject({ title: '2 huéspedes vuelven hoy', hint: 'Ana y Luis', action: 'arr', actionLabel: 'Ver llegadas', target: undefined });
  });

  it('shows money in the strip for admins and units to prepare for staff', () => {
    const snap = snapshot(props, []);
    expect(pulseItems(snap, [], 'noviembre', 2, true)[4].label).toBe('Reservado en noviembre');
    expect(pulseItems(snap, [], 'noviembre', 2, false)[4]).toMatchObject({ label: 'Por preparar hoy', value: '2' });
  });
});
