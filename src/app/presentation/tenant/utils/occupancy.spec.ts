import { describe, expect, it } from 'vitest';
import { Reservation } from '@/domain/shared/reservation/reservation.model';
import { occupiedTonight, tonightLabel } from './occupancy';

const TODAY = Math.round(Date.UTC(2026, 11, 4) / 86400000);
const stay = (unitId: string, checkIn: string, checkOut: string, status = 'CONFIRMED') =>
  ({ unitId, checkIn, checkOut, status }) as unknown as Reservation;

describe('occupiedTonight', () => {
  it('counts stays that cover tonight per unit', () => {
    const map = occupiedTonight(
      [
        stay('a', '2026-12-03', '2026-12-06'),
        stay('a', '2026-12-04T15:00:00Z', '2026-12-05'),
        stay('b', '2026-12-04', '2026-12-05', 'CHECKED_IN'),
      ],
      TODAY,
    );
    expect(map.get('a')).toBe(2);
    expect(map.get('b')).toBe(1);
  });

  it('skips stays that end today, start tomorrow, were cancelled or already left', () => {
    const map = occupiedTonight(
      [
        stay('a', '2026-12-01', '2026-12-04'),
        stay('a', '2026-12-05', '2026-12-07'),
        stay('a', '2026-12-03', '2026-12-06', 'cancelled'),
        stay('a', '2026-12-03', '2026-12-06', 'CHECKED_OUT'),
      ],
      TODAY,
    );
    expect(map.get('a')).toBeUndefined();
  });
});

describe('tonightLabel', () => {
  it.each([
    [0, 1, 'Libre'],
    [1, 1, 'Ocupada'],
    [0, 5, '5 libres'],
    [3, 5, '3 de 5 ocupadas'],
    [5, 5, 'Las 5 ocupadas'],
    [7, 5, 'Las 5 ocupadas'],
  ])('%i of %i reads "%s"', (taken, total, label) => {
    expect(tonightLabel(taken, total)).toBe(label);
  });
});
