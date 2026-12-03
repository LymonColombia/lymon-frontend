import { ShiftResponse } from '@/domain/tenant/shift/shift.model';

/** The three 8-hour shifts of the board, in display order. */
export type SlotId = 'm' | 't' | 'n';

export interface Slot {
  readonly id: SlotId;
  readonly label: string;
  readonly hours: string;
  readonly start: string;
  readonly end: string;
  readonly icon: string;
}

export const SLOTS: readonly Slot[] = [
  {
    id: 'm',
    label: 'Mañana',
    hours: '6:00 a. m. – 2:00 p. m.',
    start: '06:00',
    end: '14:00',
    icon: 'M12 3v2M5.6 7.6 7 9M18.4 7.6 17 9M3 17h18M7 17a5 5 0 0 1 10 0M8 21h8',
  },
  {
    id: 't',
    label: 'Tarde',
    hours: '2:00 – 10:00 p. m.',
    start: '14:00',
    end: '22:00',
    icon: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  },
  {
    id: 'n',
    label: 'Noche',
    hours: '10:00 p. m. – 6:00 a. m.',
    start: '22:00',
    end: '06:00',
    icon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  },
];

export const SLOT_BY_ID: Readonly<Record<SlotId, Slot>> = {
  m: SLOTS[0],
  t: SLOTS[1],
  n: SLOTS[2],
};

/** Hours a person works per shift. */
export const SHIFT_HOURS = 8;
/** Colombia's maximum weekly working time. */
export const MAX_WEEK_HOURS = 42;

const MS_PER_DAY = 86_400_000;
export const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const DOW_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Days since the epoch for a `YYYY-MM-DD` string (time part ignored), or NaN. */
export function dayNumber(iso: string | null | undefined): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!match) return Number.NaN;
  return Math.round(Date.UTC(+match[1], +match[2] - 1, +match[3]) / MS_PER_DAY);
}

/** Today in the user's own calendar, as days since the epoch. */
export function todayNumber(now: Date = new Date()): number {
  return Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / MS_PER_DAY);
}

export function dateOf(day: number): Date {
  return new Date(day * MS_PER_DAY);
}

export function isoOf(day: number): string {
  return dateOf(day).toISOString().slice(0, 10);
}

/** Monday of the week that holds `day`. */
export function mondayOf(day: number): number {
  const dow = dateOf(day).getUTCDay();
  return day - ((dow + 6) % 7);
}

/** `16 – 22 nov 2026`, or `30 nov – 6 dic 2026` when the week spans two months. */
export function weekRangeLabel(monday: number): string {
  const a = dateOf(monday);
  const b = dateOf(monday + 6);
  const tail = `${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  return a.getUTCMonth() === b.getUTCMonth()
    ? `${a.getUTCDate()} – ${tail}`
    : `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} – ${tail}`;
}

/** Which board row a stored shift belongs to, by its start hour. */
export function slotOf(startHour: string | null | undefined): SlotId {
  const hour = Number.parseInt(String(startHour ?? '').split(':')[0], 10);
  if (Number.isNaN(hour)) return 'm';
  if (hour >= 6 && hour < 14) return 'm';
  if (hour >= 14 && hour < 22) return 't';
  return 'n';
}

/** Board cell id: `<day number>|<slot>`. */
export function cellKey(day: number, slot: SlotId): string {
  return `${day}|${slot}`;
}

export function parseCellKey(key: string): { day: number; slot: SlotId } {
  const [day, slot] = key.split('|');
  return { day: Number(day), slot: slot as SlotId };
}

/** A stored shift with its id and dates normalized. */
export interface BoardShift {
  readonly id: string;
  readonly propertyId: string;
  readonly name: string;
  readonly start: number;
  /** Last day it applies; `Infinity` when the shift has no end date. */
  readonly end: number;
  readonly startHour: string;
  readonly endHour: string;
  /** Days of the week it repeats on (0 = Sunday); null means every day. */
  readonly weekdays: readonly number[] | null;
  readonly slot: SlotId;
  readonly staff: readonly string[];
}

type RawShift = ShiftResponse & { _id?: string; shiftId?: string; property_id?: string };

export function toBoardShift(raw: RawShift): BoardShift | null {
  const id = raw.id || raw._id || raw.shiftId || '';
  const start = dayNumber(raw.startDate);
  if (!id || Number.isNaN(start)) return null;
  const endRaw = raw.endDate ? dayNumber(raw.endDate) : Number.POSITIVE_INFINITY;
  const end = Number.isNaN(endRaw) || endRaw < start ? start : endRaw;
  const weekdays = Array.isArray(raw.weekdays) && raw.weekdays.length ? [...raw.weekdays] : null;
  return {
    id,
    propertyId: raw.propertyId || raw.property_id || '',
    name: raw.name ?? '',
    start,
    end,
    startHour: raw.startHour ?? '',
    endHour: raw.endHour ?? '',
    weekdays,
    slot: slotOf(raw.startHour),
    staff: [...new Set(raw.staffMemberIds ?? [])],
  };
}

/** Whether a stored shift is worked on `day`: inside its dates and on one of its weekdays. */
export function appliesOn(shift: BoardShift, day: number): boolean {
  if (day < shift.start || day > shift.end) return false;
  return !shift.weekdays || shift.weekdays.includes(dateOf(day).getUTCDay());
}

/**
 * Who works each cell of the week that starts on `monday`. A stored shift that
 * spans several days fills its row on every day it applies.
 */
export function cellsOf(shifts: readonly BoardShift[], monday: number): Record<string, string[]> {
  const cells: Record<string, string[]> = {};
  for (const shift of shifts) {
    for (let day = monday; day <= monday + 6; day++) {
      if (!appliesOn(shift, day)) continue;
      const key = cellKey(day, shift.slot);
      const list = (cells[key] ??= []);
      for (const id of shift.staff) if (!list.includes(id)) list.push(id);
    }
  }
  return cells;
}

/** `Laura G.` */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/);
  return words[0] + (words[1] ? ` ${words[1].charAt(0)}.` : '');
}

/** `LG` */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0))
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}
