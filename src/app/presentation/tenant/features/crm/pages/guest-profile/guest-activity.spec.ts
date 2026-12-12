import { CrmGuestBooking, CrmGuestEmail, CrmGuestNote } from '@/domain/tenant/crm/crm-guest.model';
import { activityOf, dayHeading, groupByDay } from './guest-activity';

const booking = (over: Partial<CrmGuestBooking>): CrmGuestBooking => ({
  id: 'b1',
  propertyId: 'p1',
  propertyName: 'Casa',
  unitId: 'u1',
  unitName: 'Apto 1',
  checkIn: '2026-12-01T00:00:00.000Z',
  checkOut: '2026-12-05T00:00:00.000Z',
  status: 'CHECKED_OUT',
  totalAmount: 100,
  source: 'DIRECT',
  createdAt: '2026-11-20T15:00:00.000Z',
  ...over,
});

const note: CrmGuestNote = {
  id: 'n1',
  note: 'Prefiere piso alto',
  type: 'preference',
  status: 'not_pinned',
  createdAt: '2026-12-10T10:00:00.000Z',
  createdById: 'u1',
};

const email: CrmGuestEmail = { id: 'e1', subject: 'Bienvenida', status: 'sent', sentById: 'u1', createdAt: '2026-12-09T09:00:00.000Z' };

describe('guest activity', () => {
  const on = new Date(2026, 11, 12);

  it('puts notes, emails and booking milestones on one timeline, newest first', () => {
    const events = activityOf([booking({})], [note], [email], [], on);
    expect(events.map((e) => e.title)).toEqual([
      'Nota de preferencia',
      'Bienvenida',
      'Check-out realizado',
      'Check-in realizado',
      'Reserva creada',
    ]);
  });

  it('never checks in a cancelled booking, nor a stay that has not started', () => {
    const cancelled = booking({ id: 'b2', status: 'CANCELLED' });
    const ahead = booking({ id: 'b3', status: 'CONFIRMED', checkIn: '2027-01-01T00:00:00.000Z', checkOut: '2027-01-04T00:00:00.000Z' });
    const titles = activityOf([cancelled, ahead], [], [], [], on).map((e) => e.title);
    expect(titles).toEqual(['Reserva creada', 'Reserva creada']);
  });

  it('groups by calendar day with today and yesterday named', () => {
    const days = groupByDay(activityOf([], [note], [email], [], on), on);
    expect(days.map((d) => d.events.length)).toEqual([1, 1]);
    expect(dayHeading(new Date(2026, 11, 12), on)).toBe('Hoy, 12 de diciembre');
    expect(dayHeading(new Date(2026, 11, 11), on)).toBe('Ayer, 11 de diciembre');
    expect(dayHeading(new Date(2025, 2, 3), on)).toBe('3 de marzo de 2025');
  });
});
