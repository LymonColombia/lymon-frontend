import { describe, expect, it } from 'vitest';
import { Unit } from '@/domain/shared/property/property.model';
import { bedsLabel, channelsOf, filterRows, toRoomRow } from './property-units.utils';

const unit = (over: Partial<Unit> = {}): Unit => ({
  id: 'u1',
  name: 'Doble superior',
  inventoryCount: 5,
  maxGuests: 2,
  pricePerNight: 180000,
  bedrooms: [{ roomName: 'Principal', beds: [{ type: 'QUEEN', count: 1 }, { type: 'SINGLE', count: 2 }] }],
  ...over,
});

describe('bedsLabel', () => {
  it('adds up beds across rooms with Spanish plurals', () => {
    expect(bedsLabel(unit())).toBe('1 queen, 2 sencillas');
  });

  it('says so when no beds were set', () => {
    expect(bedsLabel(unit({ bedrooms: [] }))).toBe('Sin camas');
  });
});

describe('channelsOf', () => {
  it('lists the OTAs with an id, in a fixed order', () => {
    expect(channelsOf(unit({ externalIds: { vrboId: 'v', airbnbId: 'a' } }))).toEqual(['ab', 'vr']);
  });
});

describe('toRoomRow', () => {
  it('caps tonight at the number of identical rooms', () => {
    const row = toRoomRow(unit(), new Map([['u1', 9]]));
    expect(row.taken).toBe(5);
    expect(row.copies).toBe(5);
  });

  it('treats a missing count as one room', () => {
    expect(toRoomRow(unit({ inventoryCount: undefined }), new Map()).copies).toBe(1);
  });

  it('carries the property name and lets the search find it', () => {
    const row = toRoomRow(unit(), new Map(), 'Hotel Laureles');
    expect(row.place).toBe('Hotel Laureles');
    expect(filterRows([row], 'laureles')).toHaveLength(1);
  });
});

describe('filterRows', () => {
  const rows = [toRoomRow(unit(), new Map()), toRoomRow(unit({ id: 'u2', name: 'Suite', bedrooms: [] }), new Map())];

  it('matches every word against name and beds, ignoring case', () => {
    expect(filterRows(rows, 'DOBLE queen').map((r) => r.id)).toEqual(['u1']);
  });

  it('keeps every row for a blank query', () => {
    expect(filterRows(rows, '  ')).toHaveLength(2);
  });
});
