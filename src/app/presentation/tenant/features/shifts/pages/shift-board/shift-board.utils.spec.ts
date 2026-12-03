import {
  appliesOn,
  cellKey,
  cellsOf,
  dayNumber,
  initialsOf,
  isoOf,
  mondayOf,
  parseCellKey,
  shortName,
  slotOf,
  toBoardShift,
  weekRangeLabel,
} from './shift-board.utils';

describe('shift-board.utils', () => {
  const monday = dayNumber('2026-11-16');

  it('finds the Monday of any day', () => {
    expect(mondayOf(dayNumber('2026-11-16'))).toBe(monday);
    expect(mondayOf(dayNumber('2026-11-19'))).toBe(monday);
    expect(mondayOf(dayNumber('2026-11-22'))).toBe(monday);
    expect(isoOf(mondayOf(dayNumber('2026-11-23')))).toBe('2026-11-23');
  });

  it('labels the week like the design', () => {
    expect(weekRangeLabel(monday)).toBe('16 – 22 nov 2026');
    expect(weekRangeLabel(dayNumber('2026-11-30'))).toBe('30 nov – 6 dic 2026');
  });

  it('puts a shift in its row by start hour', () => {
    expect(slotOf('06:00')).toBe('m');
    expect(slotOf('13:59')).toBe('m');
    expect(slotOf('14:00')).toBe('t');
    expect(slotOf('22:00')).toBe('n');
    expect(slotOf('02:00')).toBe('n');
  });

  it('round-trips cell keys', () => {
    expect(parseCellKey(cellKey(monday + 3, 't'))).toEqual({ day: monday + 3, slot: 't' });
  });

  it('spreads a multi-day shift over every day of the week it touches', () => {
    const range = toBoardShift({
      id: 'a',
      name: 'Mañana',
      propertyId: 'p',
      startDate: '2026-11-14T00:00:00.000Z',
      endDate: '2026-11-17',
      startHour: '06:00',
      endHour: '14:00',
      staffMemberIds: ['laura', 'laura'],
    })!;
    const single = toBoardShift({
      id: 'b',
      name: 'Noche',
      propertyId: 'p',
      startDate: '2026-11-17',
      endDate: '2026-11-17',
      startHour: '22:00',
      endHour: '06:00',
      staffMemberIds: ['pedro'],
    })!;

    const cells = cellsOf([range, single], monday);

    expect(range.staff).toEqual(['laura']);
    expect(cells[cellKey(monday, 'm')]).toEqual(['laura']);
    expect(cells[cellKey(monday + 1, 'm')]).toEqual(['laura']);
    expect(cells[cellKey(monday + 2, 'm')]).toBeUndefined();
    expect(cells[cellKey(monday + 1, 'n')]).toEqual(['pedro']);
  });

  it('honours weekdays and shifts with no end date', () => {
    const weekends = toBoardShift({
      id: 'w',
      name: 'Tarde',
      propertyId: 'p',
      startDate: '2026-11-01T00:00:00.000Z',
      endDate: null,
      startHour: '14:00',
      endHour: '22:00',
      weekdays: [0, 6],
      staffMemberIds: ['diana'],
    })!;

    expect(weekends.end).toBe(Number.POSITIVE_INFINITY);
    expect(appliesOn(weekends, dayNumber('2027-03-06'))).toBe(true);
    expect(appliesOn(weekends, dayNumber('2026-10-31'))).toBe(false);

    const cells = cellsOf([weekends], monday);
    expect(Object.keys(cells).sort()).toEqual([cellKey(monday + 5, 't'), cellKey(monday + 6, 't')].sort());
  });

  it('shortens names like the design', () => {
    expect(shortName('Laura Gómez')).toBe('Laura G.');
    expect(shortName('Pedro')).toBe('Pedro');
    expect(initialsOf('Diana Cifuentes Ruiz')).toBe('DC');
  });
});
