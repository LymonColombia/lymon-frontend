import {
  CrmGuestBooking,
  CrmGuestEmail,
  CrmGuestNote,
  CrmGuestRating,
} from '@/domain/tenant/crm/crm-guest.model';
import { dayOf, daysBetween, stayPlace, staysOf, today } from '@/presentation/tenant/features/crm/guest-stays';

/** What a timeline entry is about; the activity filter chips use the same keys. */
export type ActivityKind = 'note' | 'email' | 'booking' | 'review';

export interface ActivityEvent {
  /** Unique across kinds, for @for tracking. */
  id: string;
  kind: ActivityKind;
  /** Which icon the node shows. */
  icon: 'note' | 'email' | 'created' | 'checkin' | 'checkout' | 'review';
  title: string;
  /** Sorting key: when it happened. */
  at: Date;
  /** Stay dates carry no time of day, so they never show one. */
  hasTime: boolean;
  note?: CrmGuestNote;
  email?: CrmGuestEmail;
  booking?: CrmGuestBooking;
  rating?: CrmGuestRating;
}

const NOTE_TITLES: Record<CrmGuestNote['type'], string> = {
  general: 'Nota general',
  preference: 'Nota de preferencia',
  behavior: 'Nota de comportamiento',
  incident: 'Incidente',
};

const toDate = (iso: string): Date => new Date(iso);

function bookingEvents(bookings: readonly CrmGuestBooking[], on: Date): ActivityEvent[] {
  const real = new Set(staysOf(bookings).map((b) => b.id));
  return bookings.flatMap((b) => {
    const events: ActivityEvent[] = [];
    if (b.createdAt) {
      events.push({ id: `bc-${b.id}`, kind: 'booking', icon: 'created', title: 'Reserva creada', at: toDate(b.createdAt), hasTime: true, booking: b });
    }
    // a cancelled booking or a no-show never checked in, whatever its dates say
    if (real.has(b.id) && dayOf(b.checkIn) <= on) {
      events.push({ id: `bi-${b.id}`, kind: 'booking', icon: 'checkin', title: 'Check-in realizado', at: dayOf(b.checkIn), hasTime: false, booking: b });
    }
    if (real.has(b.id) && dayOf(b.checkOut) <= on) {
      events.push({ id: `bo-${b.id}`, kind: 'booking', icon: 'checkout', title: 'Check-out realizado', at: dayOf(b.checkOut), hasTime: false, booking: b });
    }
    return events;
  });
}

/**
 * Everything that happened with a guest on one timeline, newest first: notes, emails, reviews,
 * and each booking's creation, check-in and check-out once those days have come.
 */
export function activityOf(
  bookings: readonly CrmGuestBooking[],
  notes: readonly CrmGuestNote[],
  emails: readonly CrmGuestEmail[],
  ratings: readonly CrmGuestRating[],
  on = today(),
): ActivityEvent[] {
  const events: ActivityEvent[] = [
    ...notes.map<ActivityEvent>((n) => ({ id: `n-${n.id}`, kind: 'note', icon: 'note', title: NOTE_TITLES[n.type] ?? NOTE_TITLES.general, at: toDate(n.createdAt), hasTime: true, note: n })),
    ...emails.map<ActivityEvent>((e) => ({ id: `e-${e.id}`, kind: 'email', icon: 'email', title: e.subject || 'Correo sin asunto', at: toDate(e.createdAt), hasTime: true, email: e })),
    ...ratings.map<ActivityEvent>((r) => ({ id: `r-${r.id}`, kind: 'review', icon: 'review', title: `Reseña de ${r.unitName || 'la unidad'}`, at: toDate(r.createdAt), hasTime: true, rating: r })),
    ...bookingEvents(bookings, on),
  ];
  // a creation date in the future is bad data, not activity
  const now = Date.now();
  return events
    .filter((e) => !Number.isNaN(e.at.getTime()) && e.at.getTime() <= now)
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** The place a booking event is about, for its support line. */
export function activityPlace(event: ActivityEvent): string {
  return event.booking ? stayPlace(event.booking) : '';
}

const DAY_LONG = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long' });
const DAY_LONG_YEAR = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
const TIME = new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false });
const DAY_SHORT = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short' });
const DAY_SHORT_YEAR = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });

const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** "Hoy, 12 de diciembre", "Ayer, 11 de diciembre", "3 de marzo de 2025". */
export function dayHeading(day: Date, on = today()): string {
  const diff = daysBetween(startOfDay(day), startOfDay(on));
  const sameYear = day.getFullYear() === on.getFullYear();
  const date = (sameYear ? DAY_LONG : DAY_LONG_YEAR).format(day);
  if (diff === 0) return `Hoy, ${date}`;
  if (diff === 1) return `Ayer, ${date}`;
  return date.charAt(0).toUpperCase() + date.slice(1);
}

/** The time for timed events, the short date otherwise; used where events are not grouped by day. */
export function eventWhen(event: ActivityEvent, grouped: boolean): string {
  if (grouped) return event.hasTime ? TIME.format(event.at) : '';
  const format = event.at.getFullYear() === today().getFullYear() ? DAY_SHORT : DAY_SHORT_YEAR;
  return format.format(event.at).replaceAll('.', '');
}

export interface ActivityDay {
  key: string;
  heading: string;
  events: ActivityEvent[];
}

/** Consecutive events of the same calendar day, under one heading. */
export function groupByDay(events: readonly ActivityEvent[], on = today()): ActivityDay[] {
  const days: ActivityDay[] = [];
  for (const event of events) {
    const day = startOfDay(event.at);
    const key = day.toISOString();
    const last = days.at(-1);
    if (last?.key === key) last.events.push(event);
    else days.push({ key, heading: dayHeading(day, on), events: [event] });
  }
  return days;
}
