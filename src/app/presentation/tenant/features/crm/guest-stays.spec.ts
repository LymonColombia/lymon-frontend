import { CrmGuestBooking } from '@/domain/tenant/crm/crm-guest.model';
import {
  dayOf,
  formatPhone,
  formatStayRange,
  initials,
  nightsOf,
  referenceStay,
  stayProximity,
  stayStatus,
  staysOf,
} from './guest-stays';

const ON = new Date(2026, 10, 15); // 15 nov 2026

function booking(id: string, checkIn: string, checkOut: string, extra: Partial<CrmGuestBooking> = {}): CrmGuestBooking {
  return {
    id,
    propertyId: 'p1',
    propertyName: 'Casa Laureles',
    unitId: 'u1',
    unitName: 'Hab. 204',
    checkIn: `${checkIn}T00:00:00.000Z`,
    checkOut: `${checkOut}T00:00:00.000Z`,
    status: 'CONFIRMED',
    totalAmount: 300,
    source: 'DIRECT',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...extra,
  };
}

describe('guest-stays', () => {
  it('reads the calendar day from the date part, whatever the time zone', () => {
    const day = dayOf('2026-06-01T00:00:00.000Z');
    expect([day.getFullYear(), day.getMonth(), day.getDate()]).toEqual([2026, 5, 1]);
  });

  it('counts nights between check-in and check-out', () => {
    expect(nightsOf(booking('a', '2026-11-10', '2026-11-13'))).toBe(3);
  });

  it('leaves cancelled and no-show bookings out of the stays', () => {
    const stays = staysOf([
      booking('a', '2026-11-01', '2026-11-03', { status: 'CANCELLED' }),
      booking('b', '2026-11-04', '2026-11-05', { status: 'NO_SHOW' }),
      booking('c', '2026-10-01', '2026-10-03'),
    ]);
    expect(stays.map((s) => s.id)).toEqual(['c']);
  });

  describe('formatStayRange', () => {
    it('leaves the year out within the current one', () => {
      expect(formatStayRange(booking('a', '2026-12-03', '2026-12-05'), ON)).toBe('3 de dic – 5 de dic');
    });

    it('says another year once, at the end', () => {
      expect(formatStayRange(booking('a', '2027-02-14', '2027-02-18'), ON)).toBe('14 de feb – 18 de feb de 2027');
    });

    it('names both years when the stay crosses into a new one', () => {
      expect(formatStayRange(booking('a', '2025-12-26', '2026-01-02'), ON)).toBe('26 de dic de 2025 – 2 de ene de 2026');
    });
  });

  describe('stayStatus', () => {
    it('is "Sin estadías" without stays', () => {
      expect(stayStatus([], ON).key).toBe('none');
    });

    it('is "Llega hoy" on the arrival day', () => {
      expect(stayStatus([booking('a', '2026-11-15', '2026-11-18')], ON).label).toBe('Llega hoy');
    });

    it('is "Hospedado" on the arrival day once checked in', () => {
      const b = booking('a', '2026-11-15', '2026-11-18', { status: 'CHECKED_IN' });
      expect(stayStatus([b], ON)).toEqual({ key: 'in', label: 'Hospedado', tone: 'ok' });
    });

    it('is "Sale hoy" on the departure day', () => {
      expect(stayStatus([booking('a', '2026-11-12', '2026-11-15')], ON).label).toBe('Sale hoy');
    });

    it('is "Hospedado" in the middle of a stay', () => {
      expect(stayStatus([booking('a', '2026-11-12', '2026-11-18')], ON)).toEqual({ key: 'in', label: 'Hospedado', tone: 'ok' });
    });

    it('is "Por llegar" with only a future stay', () => {
      expect(stayStatus([booking('a', '2026-10-01', '2026-10-03'), booking('b', '2026-12-01', '2026-12-03')], ON).key).toBe('soon');
    });

    it('is "Anterior" when every stay is over', () => {
      expect(stayStatus([booking('a', '2026-10-01', '2026-10-03')], ON).key).toBe('past');
    });
  });

  describe('referenceStay', () => {
    it('is the next stay for a guest about to arrive', () => {
      const stays = [booking('old', '2026-09-01', '2026-09-03'), booking('next', '2026-12-01', '2026-12-03')];
      expect(referenceStay(stays, ON)?.id).toBe('next');
    });

    it('is the stay in progress for a guest in house', () => {
      const stays = [booking('now', '2026-11-14', '2026-11-16'), booking('next', '2026-12-01', '2026-12-03')];
      expect(referenceStay(stays, ON)?.id).toBe('now');
    });

    it('is the latest stay for a past guest', () => {
      const stays = [booking('older', '2026-08-01', '2026-08-03'), booking('latest', '2026-10-01', '2026-10-03')];
      expect(referenceStay(stays, ON)?.id).toBe('latest');
    });
  });

  it('sorts in-house guests first, then upcoming by date, then past ones', () => {
    const inHouse = stayProximity([booking('a', '2026-11-14', '2026-11-16')], ON);
    const soon = stayProximity([booking('a', '2026-11-20', '2026-11-22')], ON);
    const past = stayProximity([booking('a', '2026-11-01', '2026-11-03')], ON);
    const none = stayProximity([], ON);
    expect([inHouse, soon, past, none]).toEqual([0, 5, 1012, 99_999]);
  });

  it('builds initials and spaced phones', () => {
    expect(initials('María  José González')).toBe('MJ');
    expect(initials('  ')).toBe('?');
    expect(formatPhone('+573001234567')).toBe('+57 3001234567');
    expect(formatPhone('+34 612 345 678')).toBe('+34 612 345 678');
  });
});
