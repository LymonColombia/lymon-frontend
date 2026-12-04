import { describe, expect, it } from 'vitest';

import { Reservation } from '@/domain/shared/reservation/reservation.model';
import { dayNumber } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';
import {
  GuestRow,
  ReportStay,
  channelShares,
  guestRows,
  inWindow,
  loyalty,
  propertyShares,
  reportSummary,
  reportsUnlocked,
  sharesText,
  shortDay,
  tagRows,
  toReportStay,
  topGuests,
} from './guest-report.utils';

const TODAY = dayNumber('2026-11-16');

function stay(over: Partial<ReportStay>): ReportStay {
  return {
    id: 's',
    guestId: 'g1',
    guest: 'Ana Ruiz',
    propertyId: 'p1',
    channel: 'ly',
    start: TODAY - 10,
    end: TODAY - 8,
    nights: 2,
    total: 1_000_000,
    lead: 10,
    ...over,
  };
}

/** A guest row with only its stay count, for the loyalty ring. */
const row = (stays: number): GuestRow => ({ id: '', name: '', stays, nights: 0, paid: 0, last: 0, tags: [] });

/** Guest rows as of today, with the CRM tags when a test needs them. */
const rowsOf = (stays: readonly ReportStay[], tags?: ReadonlyMap<string, readonly string[]>): GuestRow[] =>
  guestRows(stays, TODAY, tags);

function reservation(over: Partial<Reservation>): Reservation {
  return {
    id: 'r1',
    tenantId: 't',
    propertyId: 'p1',
    unitId: 'u1',
    guestId: 'g1',
    checkIn: '2026-11-10',
    checkOut: '2026-11-12',
    nights: 2,
    source: 'AIRBNB',
    status: 'finished',
    guestsCount: 2,
    pricePerNight: 100,
    totalPrice: 200,
    createdAt: '2026-10-20T15:30:00Z',
    updatedAt: '',
    ...over,
  };
}

describe('guest report utils', () => {
  it('opens reports from Plus up, and in the trial', () => {
    expect(reportsUnlocked('LYMON_ONE')).toBe(false);
    expect(reportsUnlocked('PLUS')).toBe(true);
    expect(reportsUnlocked('PRIME')).toBe(true);
    expect(reportsUnlocked('TRIAL')).toBe(true);
    expect(reportsUnlocked(null)).toBe(true);
  });

  it('turns a reservation into a stay with its lead time', () => {
    expect(toReportStay(reservation({}), 'Ana')).toMatchObject({ channel: 'ab', nights: 2, total: 200, lead: 21 });
    expect(toReportStay(reservation({ createdAt: '2026-11-11' }), 'Ana')?.lead).toBe(0);
    expect(toReportStay(reservation({ createdAt: '' }), 'Ana')?.lead).toBeNull();
    expect(toReportStay(reservation({ status: 'cancelled' }), 'Ana')).toBeNull();
    expect(toReportStay(reservation({ checkOut: '2026-11-10' }), 'Ana')).toBeNull();
  });

  it('keeps the stays that began in the last twelve months', () => {
    const list = [stay({ id: 'old', start: TODAY - 400 }), stay({ id: 'in', start: TODAY - 30 }), stay({ id: 'now', start: TODAY }), stay({ id: 'next', start: TODAY + 3 })];
    expect(inWindow(list, TODAY).map((s) => s.id)).toEqual(['in', 'now']);
  });

  it('counts stays, nights, money from ended stays and the last visit per guest', () => {
    const stays = [
      stay({ id: 'a', start: TODAY - 40, end: TODAY - 37, nights: 3 }),
      stay({ id: 'b', start: TODAY - 1, end: TODAY + 2, nights: 3 }),
      stay({ id: 'c', guestId: 'g2', guest: 'Luis Gómez' }),
    ];
    const rows = rowsOf(stays, new Map([['g1', ['VIP']]]));
    expect(rows[0]).toMatchObject({ id: 'g1', stays: 2, nights: 6, paid: 1_000_000, last: TODAY - 1, tags: ['VIP'] });
    expect(rows[1]).toMatchObject({ id: 'g2', stays: 1, tags: [] });
  });

  it('opens with the figures, who comes back drawn as a share, money only for admins', () => {
    const stays = [stay({ id: 'a', lead: 10 }), stay({ id: 'b', lead: 30 }), stay({ id: 'c', guestId: 'g2', total: 500_000, lead: null })];
    const rows = rowsOf(stays);
    const admin = reportSummary(rows, stays, true);
    const line = (k: { sub: { figure: string; text: string }[] }) => k.sub.map((f) => [f.figure, f.text]);
    expect(admin.figures.map((k) => [k.label, k.value, k.bar])).toEqual([
      ['Huéspedes', '2', null],
      ['Vuelven', '50 %', 0.5],
      ['Gasto por huésped', '$ 1.250.000', null],
      ['Anticipación media', '20 días', null],
    ]);
    expect(admin.figures.map(line)).toEqual([
      [['3', 'estadías'], ['1,5', 'por huésped']],
      [['1', 'con 2 o más estadías']],
      [['', 'Solo estadías ya terminadas']],
      [['', 'Entre la reserva y la llegada']],
    ]);
    expect(reportSummary(rows, stays, false).figures.map((k) => k.label)).not.toContain('Gasto por huésped');
    expect(reportSummary([], [], true).figures[0].sub).toEqual([{ figure: '0', text: 'estadías' }]);
    expect(reportSummary([], [], true).figures[2].value).toBe('Sin datos');
  });

  it('counts guests by how many times they stayed, four or more together', () => {
    const rows = [1, 1, 1, 2, 3, 5, 9].map(row);
    const buckets = loyalty(rows);
    expect(buckets.map((b) => [b.label, b.n, b.pct])).toEqual([
      ['1 estadía', 3, 43],
      ['2 estadías', 1, 14],
      ['3 estadías', 1, 14],
      ['4 o más', 2, 29],
    ]);
    // the arcs follow one another round the ring and close it
    expect(buckets[2].start).toBeCloseTo(buckets[0].arc + buckets[1].arc);
    expect(buckets.reduce((sum, b) => sum + b.arc, 0)).toBeCloseTo(100);
    expect(loyalty([]).map((b) => b.arc)).toEqual([0, 0, 0, 0]);
    expect(buckets[0].dash).toBe(`${(3 / 7) * 100 - 1} 100`);
  });

  it('never draws a negative arc, and one bucket alone closes the ring', () => {
    // one guest in 150 is under the gap between arcs
    const many = [...Array.from({ length: 149 }, () => row(1)), row(4)];
    expect(loyalty(many)[3].dash).toBe('0 100');
    expect(loyalty([row(2), row(2)])[1].dash).toBe('100 100');
  });

  it('ranks the best guests by spend or by stays', () => {
    const rows = rowsOf([
      stay({ id: 'a', total: 900_000 }),
      stay({ id: 'b', guestId: 'g2', guest: 'Luis Gómez', total: 2_000_000 }),
      stay({ id: 'c', total: 300_000, start: TODAY - 3, end: TODAY - 1 }),
    ]);
    const byPaid = topGuests(rows, 'paid', TODAY, true);
    expect(byPaid.map((r) => r.name)).toEqual(['Luis Gómez', 'Ana Ruiz']);
    expect(byPaid[0]).toMatchObject({ rank: 1, paid: '$ 2.000.000' });

    const byStays = topGuests(rows, 'stays', TODAY, false);
    expect(byStays.map((r) => [r.name, r.stays, r.last, r.paid])).toEqual([
      ['Ana Ruiz', 2, '13 nov', ''],
      ['Luis Gómez', 1, '6 nov', ''],
    ]);
  });

  it('splits the stays by channel, per property and by lead time', () => {
    const stays = [
      stay({ id: 'a', channel: 'ly', lead: 4 }),
      stay({ id: 'b', channel: 'ly', lead: 6 }),
      stay({ id: 'm', channel: 'mn', lead: 20 }),
      stay({ id: 'c', channel: 'bk', propertyId: 'p2', lead: 40 }),
      stay({ id: 'd', channel: 'ab', propertyId: 'p2', lead: null }),
    ];
    const shares = channelShares(stays);
    expect(shares.map((c) => [c.label, c.n, c.pct, c.lead])).toEqual([
      ['LyHost directa', 2, 40, '5 días'],
      ['Manual', 1, 20, '20 días'],
      ['Airbnb', 1, 20, 'Sin datos'],
      ['Booking.com', 1, 20, '40 días'],
    ]);
    expect(sharesText(shares)).toBe('LyHost directa 40 %, Manual 20 %, Airbnb 20 %, Booking.com 20 %');

    const props = propertyShares([{ id: 'p1', name: 'Casa Laureles' }, { id: 'p2', name: 'Hostal Centro' }], stays);
    expect(props.map((p) => [p.name, p.count, p.segments.map((s) => s.channel)])).toEqual([
      ['Casa Laureles', '3 estadías', ['ly', 'mn']],
      ['Hostal Centro', '2 estadías', ['ab', 'bk']],
    ]);
    expect(props[1].text).toBe('Airbnb 50 %, Booking.com 50 %');
    expect(propertyShares([{ id: 'p9', name: 'Finca' }], stays)[0].text).toBe('Sin estadías');
  });

  it('never adds unnamed bookings up into one returning guest', () => {
    const unnamed = { guestId: '', guest: '' };
    const rows = rowsOf([
      stay({ id: 'a', ...unnamed }),
      stay({ id: 'b', ...unnamed }),
      stay({ id: 'c', guestId: '' }),
      stay({ id: 'd', guestId: '', guest: 'ana ruiz' }),
    ]);
    expect(rows.map((r) => [r.name, r.stays])).toEqual([
      ['Huésped', 1],
      ['Huésped', 1],
      ['Ana Ruiz', 2],
    ]);
  });

  it('groups guests by tag, highest spend first', () => {
    const stays = [
      stay({ id: 'a', total: 2_000_000 }),
      stay({ id: 'b', total: 0, start: TODAY - 5, end: TODAY - 3 }),
      stay({ id: 'c', guestId: 'g2', total: 500_000 }),
    ];
    const tags = new Map([
      ['g1', ['VIP', 'Familia']],
      ['g2', ['Familia']],
    ]);
    const rows = rowsOf(stays, tags);
    expect(tagRows(rows, true)).toEqual([
      { tag: 'VIP', guests: 1, back: '100 %', avg: '$ 2.000.000' },
      { tag: 'Familia', guests: 2, back: '50 %', avg: '$ 1.250.000' },
    ]);
    expect(tagRows(rows, false).map((t) => t.tag)).toEqual(['Familia', 'VIP']);
  });

  it('writes short dates', () => {
    expect(shortDay(TODAY, TODAY)).toBe('16 nov');
    expect(shortDay(dayNumber('2025-12-03'), TODAY)).toBe('3 dic 2025');
  });
});
