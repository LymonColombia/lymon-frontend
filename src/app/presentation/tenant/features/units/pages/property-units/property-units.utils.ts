import { Unit } from '@/domain/shared/property/property.model';

/** OTA channels a unit is linked to; the colours come from the LyHost channel tokens. */
export type RoomChannel = 'ab' | 'bk' | 'vr';

export const CHANNEL_LABELS: Readonly<Record<RoomChannel, string>> = { ab: 'Airbnb', bk: 'Booking', vr: 'Vrbo' };

export interface RoomRow {
  id: string;
  name: string;
  photo: string | null;
  /** Identical rooms of this type (`inventoryCount`), at least 1. */
  copies: number;
  guests: number;
  beds: string;
  price: number;
  /** Rooms of this type booked tonight, capped at `copies`. */
  taken: number;
  channels: RoomChannel[];
  /** The property it belongs to, shown only in the all-properties view. */
  place: string | null;
  /** Lower-case text the search box matches against. */
  haystack: string;
}

const BED_WORDS: Readonly<Record<string, [string, string]>> = {
  SINGLE: ['sencilla', 'sencillas'],
  DOUBLE: ['doble', 'dobles'],
  QUEEN: ['queen', 'queen'],
  KING: ['king', 'king'],
  SOFA_BED: ['sofá cama', 'sofás cama'],
};

/** "1 queen, 2 sencillas", or "Sin camas" when none were set. */
export function bedsLabel(unit: Unit): string {
  const counts = new Map<string, number>();
  for (const bed of unit.bedrooms?.flatMap((room) => room.beds ?? []) ?? []) {
    counts.set(bed.type, (counts.get(bed.type) ?? 0) + (bed.count || 0));
  }
  const parts = [...counts].filter(([, n]) => n > 0).map(([type, n]) => {
    const [one, many] = BED_WORDS[type] ?? [type.toLowerCase(), type.toLowerCase()];
    return `${n} ${n === 1 ? one : many}`;
  });
  return parts.length ? parts.join(', ') : 'Sin camas';
}

export function channelsOf(unit: Unit): RoomChannel[] {
  const ids = unit.externalIds ?? {};
  const out: RoomChannel[] = [];
  if (ids.airbnbId) out.push('ab');
  if (ids.bookingId) out.push('bk');
  if (ids.vrboId) out.push('vr');
  return out;
}

export function toRoomRow(unit: Unit, occupied: ReadonlyMap<string, number>, place?: string): RoomRow {
  const copies = Math.max(1, unit.inventoryCount ?? 1);
  const beds = bedsLabel(unit);
  return {
    id: unit.id,
    name: unit.name,
    photo: unit.mediaUrls?.[0] ?? null,
    copies,
    guests: unit.maxGuests ?? 0,
    beds,
    price: unit.pricePerNight ?? 0,
    taken: Math.min(occupied.get(unit.id) ?? 0, copies),
    channels: channelsOf(unit),
    place: place ?? null,
    haystack: `${unit.name} ${beds} ${place ?? ''}`.toLocaleLowerCase('es'),
  };
}

/** Rows whose name or beds contain every word of the query. */
export function filterRows(rows: readonly RoomRow[], query: string): RoomRow[] {
  const words = query.toLocaleLowerCase('es').split(/\s+/).filter(Boolean);
  return words.length ? rows.filter((r) => words.every((w) => r.haystack.includes(w))) : [...rows];
}
