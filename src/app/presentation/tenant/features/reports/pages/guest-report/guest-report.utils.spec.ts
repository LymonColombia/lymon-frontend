import { describe, expect, it } from 'vitest';

import { Reservation } from '@/domain/shared/reservation/reservation.model';
import { dayNumber } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';
import {
  ReportStay,
  channelShares,
  guestRows,
  inWindow,
  initials,
  leadByChannel,
  propertyShares,
  reportKpis,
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
    const rows = guestRows(
      [
        stay({ id: 'a', start: TODAY - 40, end: TODAY - 37, nights: 3 }),
        stay({ id: 'b', start: TODAY - 1, end: TODAY + 2, nights: 3 }),
        stay({ id: 'c', guestId: 'g2', guest: 'Luis Gómez' }),
      ],
      TODAY,
      new Map([['g1', ['VIP']]]),
    );
    expect(rows[0]).toMatchObject({ id: 'g1', stays: 2, nights: 6, paid: 1_000_000, last: TODAY - 1, tags: ['VIP'] });
    expect(rows[1]).toMatchObject({ id: 'g2', stays: 1, tags: [] });
  });

  it('fills the strip like the design, with money only for admins', () => {
    const stays = [stay({ id: 'a', lead: 10 }), stay({ id: 'b', lead: 30 }), stay({ id: 'c', guestId: 'g2', total: 500_000, lead: null })];
    const rows = guestRows(stays, TODAY);
    const admin = reportKpis(rows, stays, true);
    expect(admin.map((k) => [k.label, k.value])).toEqual([
      ['Huéspedes', '2'],
      ['Vuelven', '50 %'],
      ['Estadías por huésped', '1,5'],
      ['Gasto por huésped', '$ 1.250.000'],
      ['Anticipación media', '20 días'],
    ]);
    expect(admin[0].sub).toBe('3 estadías en total');
    expect(admin[1].sub).toBe('1 huésped con 2 o más estadías');
    expect(reportKpis(rows, stays, false).map((k) => k.label)).not.toContain('Gasto por huésped');
    expect(reportKpis([], [], true)[1].value).toBe('—');
  });

  it('ranks the best guests by spend or by stays', () => {
    const rows = guestRows(
      [
        stay({ id: 'a', guestId: 'g1', guest: 'Ana Ruiz', total: 900_000 }),
        stay({ id: 'b', guestId: 'g2', guest: 'Luis Gómez', total: 2_000_000 }),
        stay({ id: 'c', guestId: 'g1', guest: 'Ana Ruiz', total: 300_000, start: TODAY - 3, end: TODAY - 1 }),
      ],
      TODAY,
    );
    const byPaid = topGuests(rows, 'paid', TODAY, true);
    expect(byPaid.map((r) => r.name)).toEqual(['Luis Gómez', 'Ana Ruiz']);
    expect(byPaid[0]).toMatchObject({ rank: 1, initials: 'LG', paid: '$ 2.000.000', bar: 100 });
    expect(byPaid[1].bar).toBe(60);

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
      stay({ id: 'c', channel: 'bk', propertyId: 'p2', lead: 40 }),
      stay({ id: 'd', channel: 'ab', propertyId: 'p2', lead: null }),
    ];
    const shares = channelShares(stays);
    expect(shares.map((c) => [c.label, c.n, c.pct])).toEqual([
      ['Directa', 2, 50],
      ['Booking.com', 1, 25],
      ['Airbnb', 1, 25],
    ]);
    expect(sharesText(shares)).toBe('Directa 50 %, Booking.com 25 %, Airbnb 25 %');

    const props = propertyShares([{ id: 'p1', name: 'Casa Laureles' }, { id: 'p2', name: 'Hostal Centro' }], stays);
    expect(props.map((p) => [p.name, p.count, p.segments.map((s) => s.channel)])).toEqual([
      ['Casa Laureles', '2 estadías', ['ly']],
      ['Hostal Centro', '2 estadías', ['bk', 'ab']],
    ]);

    expect(leadByChannel(stays)).toEqual([
      { channel: 'ly', label: 'Directa', value: '5 días' },
      { channel: 'bk', label: 'Booking.com', value: '40 días' },
    ]);
  });

  it('groups guests by tag, highest spend first', () => {
    const rows = guestRows(
      [
        stay({ id: 'a', guestId: 'g1', total: 2_000_000 }),
        stay({ id: 'b', guestId: 'g1', total: 0, start: TODAY - 5, end: TODAY - 3 }),
        stay({ id: 'c', guestId: 'g2', total: 500_000 }),
      ],
      TODAY,
      new Map([
        ['g1', ['VIP', 'Familia']],
        ['g2', ['Familia']],
      ]),
    );
    expect(tagRows(rows, true)).toEqual([
      { tag: 'VIP', guests: 1, back: '100 %', avg: '$ 2.000.000', bar: 100 },
      { tag: 'Familia', guests: 2, back: '50 %', avg: '$ 1.250.000', bar: 62.5 },
    ]);
    expect(tagRows(rows, false).map((t) => t.tag)).toEqual(['Familia', 'VIP']);
  });

  it('writes initials and short dates', () => {
    expect(initials('santiago  arango')).toBe('SA');
    expect(shortDay(TODAY, TODAY)).toBe('16 nov');
    expect(shortDay(dayNumber('2025-12-03'), TODAY)).toBe('3 dic 2025');
  });
});
