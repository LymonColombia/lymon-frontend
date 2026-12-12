import {
  CrmGuestBooking,
  CrmGuestBookingSource,
  CrmGuestBookingStatus,
} from '@/domain/tenant/crm/crm-guest.model';

/** Where a guest is relative to today, worked out from their stays. */
export type StayStatusKey = 'none' | 'in' | 'soon' | 'past';
/** ok and wait are today's business (strong), plain is ahead (ink), off is behind or nothing (muted). */
export type StayStatusTone = 'ok' | 'wait' | 'plain' | 'off';

export interface StayStatus {
  key: StayStatusKey;
  label: string;
  tone: StayStatusTone;
}

export type SourceCls = 'ly' | 'bk' | 'ab' | 'vr';

const MS_PER_DAY = 86_400_000;
/** Past stays sort after every current or upcoming one. */
const PAST_PROXIMITY_OFFSET = 1000;
const NO_STAY_PROXIMITY = 99_999;

/** Bookings that never turned into a stay. */
const NOT_A_STAY: ReadonlySet<CrmGuestBookingStatus> = new Set(['CANCELLED', 'NO_SHOW']);

export const SOURCE_META: Record<CrmGuestBookingSource, { label: string; cls: SourceCls }> = {
  DIRECT: { label: 'Directa', cls: 'ly' },
  MANUAL: { label: 'Manual', cls: 'ly' },
  BOOKING: { label: 'Booking.com', cls: 'bk' },
  AIRBNB: { label: 'Airbnb', cls: 'ab' },
  VRBO: { label: 'Vrbo', cls: 'vr' },
};

export const BOOKING_STATUS_META: Record<CrmGuestBookingStatus, { label: string; tone: StayStatusTone }> = {
  PENDING: { label: 'Pendiente', tone: 'wait' },
  CONFIRMED: { label: 'Confirmada', tone: 'ok' },
  CHECKED_IN: { label: 'Check-in', tone: 'ok' },
  CHECKED_OUT: { label: 'Check-out', tone: 'off' },
  CANCELLED: { label: 'Cancelada', tone: 'off' },
  NO_SHOW: { label: 'No se presentó', tone: 'off' },
};

/**
 * The calendar day of an ISO date. The API sends stay dates as UTC midnight,
 * so the date part is read directly; new Date() would shift it a day west of UTC.
 */
export function dayOf(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function today(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

export function nightsOf(booking: CrmGuestBooking): number {
  return Math.max(0, daysBetween(dayOf(booking.checkIn), dayOf(booking.checkOut)));
}

/** Bookings that are (or will be) a real stay, newest check-in first. */
export function staysOf(bookings: readonly CrmGuestBooking[]): CrmGuestBooking[] {
  return bookings
    .filter((b) => !NOT_A_STAY.has(b.status))
    .sort((a, b) => dayOf(b.checkIn).getTime() - dayOf(a.checkIn).getTime());
}

export function currentStay(bookings: readonly CrmGuestBooking[], on = today()): CrmGuestBooking | null {
  return (
    staysOf(bookings).find((b) => dayOf(b.checkIn) <= on && dayOf(b.checkOut) >= on) ?? null
  );
}

export function nextStay(bookings: readonly CrmGuestBooking[], on = today()): CrmGuestBooking | null {
  const upcoming = staysOf(bookings).filter((b) => dayOf(b.checkIn) > on);
  return upcoming.at(-1) ?? null;
}

/** The most recent stay that has already started. */
export function lastStartedStay(bookings: readonly CrmGuestBooking[], on = today()): CrmGuestBooking | null {
  return staysOf(bookings).find((b) => dayOf(b.checkIn) <= on) ?? null;
}

export function stayStatus(bookings: readonly CrmGuestBooking[], on = today()): StayStatus {
  const stays = staysOf(bookings);
  if (stays.length === 0) return { key: 'none', label: 'Sin estadías', tone: 'off' };

  const now = currentStay(stays, on);
  if (now) {
    // On arrival day a guest already checked in is staying, not arriving.
    if (now.status !== 'CHECKED_IN' && daysBetween(dayOf(now.checkIn), on) === 0) return { key: 'soon', label: 'Llega hoy', tone: 'wait' };
    if (daysBetween(on, dayOf(now.checkOut)) === 0) return { key: 'in', label: 'Sale hoy', tone: 'ok' };
    return { key: 'in', label: 'Hospedado', tone: 'ok' };
  }
  if (nextStay(stays, on)) return { key: 'soon', label: 'Por llegar', tone: 'plain' };
  return { key: 'past', label: 'Anterior', tone: 'off' };
}

/** The stay the list shows for a guest: the next one when they are about to arrive, otherwise the latest. */
export function referenceStay(bookings: readonly CrmGuestBooking[], on = today()): CrmGuestBooking | null {
  const stays = staysOf(bookings);
  const upcoming = nextStay(stays, on);
  if (upcoming && stayStatus(stays, on).key === 'soon' && !currentStay(stays, on)) return upcoming;
  return lastStartedStay(stays, on) ?? stays.at(-1) ?? null;
}

/** Sort key for "Estadía": in-house first, then the soonest arrivals, then the most recent departures. */
export function stayProximity(bookings: readonly CrmGuestBooking[], on = today()): number {
  const stays = staysOf(bookings);
  if (currentStay(stays, on)) return 0;
  const upcoming = nextStay(stays, on);
  if (upcoming) return daysBetween(on, dayOf(upcoming.checkIn));
  const last = lastStartedStay(stays, on);
  if (!last) return NO_STAY_PROXIMITY;
  return PAST_PROXIMITY_OFFSET + daysBetween(dayOf(last.checkOut), on);
}

export function stayPlace(booking: CrmGuestBooking): string {
  return [booking.propertyName, booking.unitName].filter(Boolean).join(', ') || 'Propiedad no disponible';
}

const SHORT_DATE = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short' });
const SHORT_DATE_YEAR = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
const DATE_TIME = new Intl.DateTimeFormat('es-CO', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const clean = (text: string): string => text.replaceAll('.', '');
const NO_DATE = 'Sin fecha';

/** "12 nov", with the year only when it is not the current one. */
export function formatShortDate(iso: string): string {
  if (!iso) return NO_DATE;
  const day = dayOf(iso);
  if (Number.isNaN(day.getTime())) return NO_DATE;
  const sameYear = day.getFullYear() === today().getFullYear();
  return clean((sameYear ? SHORT_DATE : SHORT_DATE_YEAR).format(day));
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? NO_DATE : clean(DATE_TIME.format(date));
}

/**
 * "3 de dic – 5 de dic", the year said once at the end when it is not this one ("… – 18 de feb de 2027").
 * A stay that crosses into a new year names both years.
 */
export function formatStayRange(booking: CrmGuestBooking, on = today()): string {
  const start = dayOf(booking.checkIn);
  const end = dayOf(booking.checkOut);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return `${formatShortDate(booking.checkIn)} – ${formatShortDate(booking.checkOut)}`;
  }
  if (start.getFullYear() !== end.getFullYear()) {
    return `${clean(SHORT_DATE_YEAR.format(start))} – ${clean(SHORT_DATE_YEAR.format(end))}`;
  }
  const showYear = end.getFullYear() !== on.getFullYear();
  return `${clean(SHORT_DATE.format(start))} – ${clean((showYear ? SHORT_DATE_YEAR : SHORT_DATE).format(end))}`;
}

const MONEY = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export function formatMoney(amount: number): string {
  return MONEY.format(amount);
}

const STARS = 5;

/** Five flags, true for each star a rating fills. */
export function starsOf(rate: number): boolean[] {
  return Array.from({ length: STARS }, (_, i) => i < Math.round(rate));
}

/** [0, 1, …, n - 1], for placeholder rows. */
export const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

export function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || '?'
  );
}

/** "+573001234567" reads better as "+57 3001234567". */
export function formatPhone(phone: string): string {
  if (!phone.startsWith('+') || phone.includes(' ')) return phone;
  const digits = phone.slice(1);
  if (digits.length <= 10) return phone;
  return `+${digits.slice(0, -10)} ${digits.slice(-10)}`;
}
