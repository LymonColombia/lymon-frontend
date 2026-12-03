/* Reportes · Huéspedes, built from design/lyhost (spec/dashboard/sections/13-reportes-huespedes.html). */
import { PlanType } from '@/domain/tenant/auth/auth.model';
import { Reservation } from '@/domain/shared/reservation/reservation.model';
import {
  CHANNEL_ORDER,
  Channel,
  channelOf,
  dateOf,
  dayNumber,
} from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';
import { money, plural } from '@/presentation/tenant/features/dashboard/pages/dashboard/dashboard.utils';

/** The report looks back one year from today. */
export const WINDOW_DAYS = 365;
export const TOP_LIMIT = 10;

export type ReportSort = 'paid' | 'stays';

/** One stay, in days since the epoch. `lead` is how many days before arrival it was booked. */
export interface ReportStay {
  id: string;
  guestId: string;
  guest: string;
  propertyId: string;
  channel: Channel;
  start: number;
  end: number;
  nights: number;
  total: number;
  lead: number | null;
}

export interface ReportProperty {
  id: string;
  name: string;
}

export interface GuestRow {
  key: string;
  /** Empty when the stay has no guest record, so there is no profile to open. */
  id: string;
  name: string;
  stays: number;
  nights: number;
  /** Money from stays that already ended. */
  paid: number;
  last: number;
  tags: string[];
}

export interface Kpi {
  label: string;
  value: string;
  sub: string;
}

export interface TopRow {
  rank: number;
  id: string;
  name: string;
  initials: string;
  stays: number;
  nights: number;
  paid: string;
  last: string;
  bar: number;
}

export interface ChannelShare {
  channel: Channel;
  label: string;
  n: number;
  pct: number;
}

export interface PropertyShare {
  id: string;
  name: string;
  count: string;
  segments: ChannelShare[];
}

export interface ChannelLead {
  channel: Channel;
  label: string;
  value: string;
}

export interface TagRow {
  tag: string;
  guests: number;
  back: string;
  avg: string;
  bar: number;
}

const CANCELLED = new Set(['cancelled', 'canceled', 'cancelada']);
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** How the report names each channel; LyHost bookings are the direct ones. */
export const CHANNEL_LABELS: Readonly<Record<Channel, string>> = {
  ly: 'Directa',
  bk: 'Booking.com',
  ab: 'Airbnb',
  ot: 'Otros',
};

/** Reports start at LyHost Plus. The trial opens every module; an unknown plan is not blocked. */
export function reportsUnlocked(plan: PlanType | null): boolean {
  return plan !== 'LYMON_ONE';
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

/** `16 nov`, with the year when it is not this one: `3 dic 2025`. */
export function shortDay(day: number, today: number): string {
  const d = dateOf(day);
  const year = d.getUTCFullYear() === dateOf(today).getUTCFullYear() ? '' : ` ${d.getUTCFullYear()}`;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year}`;
}

/** `1,2` */
function decimal(value: number): string {
  return value.toFixed(1).replace('.', ',');
}

function pctOf(part: number, whole: number): number {
  return whole ? Math.round((part / whole) * 100) : 0;
}

function average(values: readonly number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

function days(n: number): string {
  return plural(n, 'día', 'días');
}

export function toReportStay(r: Reservation, guest: string): ReportStay | null {
  const status = String(r.status ?? '').trim().toLowerCase();
  const start = dayNumber(r.checkIn);
  const end = dayNumber(r.checkOut);
  if (CANCELLED.has(status) || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const booked = dayNumber(r.createdAt);
  return {
    id: r.id,
    guestId: r.guestId ?? '',
    guest,
    propertyId: r.propertyId,
    channel: channelOf(r.source),
    start,
    end,
    nights: end - start,
    total: Number(r.totalPrice) || 0,
    // A stay recorded after the guest arrived was booked on the day.
    lead: Number.isFinite(booked) ? Math.max(0, start - booked) : null,
  };
}

/** Stays that began in the last twelve months, today included. Future bookings are not visits yet. */
export function inWindow(stays: readonly ReportStay[], today: number): ReportStay[] {
  return stays.filter((s) => s.start <= today && s.start > today - WINDOW_DAYS);
}

/** One row per guest, newest stay first in `last`. */
export function guestRows(
  stays: readonly ReportStay[],
  today: number,
  tagsOf: ReadonlyMap<string, readonly string[]> = new Map(),
): GuestRow[] {
  const rows = new Map<string, GuestRow>();
  for (const s of stays) {
    const key = s.guestId || `name:${s.guest.toLowerCase()}`;
    let row = rows.get(key);
    if (!row) {
      row = { key, id: s.guestId, name: s.guest, stays: 0, nights: 0, paid: 0, last: s.start, tags: [...(tagsOf.get(s.guestId) ?? [])] };
      rows.set(key, row);
    }
    row.stays++;
    row.nights += s.nights;
    if (s.end <= today) row.paid += s.total;
    row.last = Math.max(row.last, s.start);
  }
  return [...rows.values()];
}

export function reportKpis(rows: readonly GuestRow[], stays: readonly ReportStay[], seesMoney: boolean): Kpi[] {
  const back = rows.filter((r) => r.stays >= 2).length;
  const paying = rows.filter((r) => r.paid > 0);
  const leads = stays.map((s) => s.lead).filter((l): l is number => l !== null);

  const kpis: Kpi[] = [
    { label: 'Huéspedes', value: String(rows.length), sub: plural(stays.length, 'estadía en total', 'estadías en total') },
    {
      label: 'Vuelven',
      value: rows.length ? `${pctOf(back, rows.length)} %` : '—',
      sub: plural(back, 'huésped con 2 o más estadías', 'huéspedes con 2 o más estadías'),
    },
    { label: 'Estadías por huésped', value: rows.length ? decimal(stays.length / rows.length) : '—', sub: 'Promedio' },
  ];
  if (seesMoney) {
    kpis.push({
      label: 'Gasto por huésped',
      value: paying.length ? money(average(paying.map((r) => r.paid))) : '—',
      sub: 'En estadías terminadas',
    });
  }
  kpis.push({
    label: 'Anticipación media',
    value: leads.length ? days(Math.round(average(leads))) : '—',
    sub: 'Entre la reserva y la llegada',
  });
  return kpis;
}

/** The best guests, by money spent or by how many times they came. Ties go to the other measure. */
export function topGuests(rows: readonly GuestRow[], sort: ReportSort, today: number, seesMoney: boolean): TopRow[] {
  const value = (r: GuestRow) => (sort === 'paid' ? r.paid : r.stays);
  const top = [...rows]
    .sort((a, b) => (sort === 'paid' ? b.paid - a.paid || b.stays - a.stays : b.stays - a.stays || b.paid - a.paid))
    .slice(0, TOP_LIMIT);
  const max = Math.max(1, ...top.map(value));
  return top.map((r, i) => ({
    rank: i + 1,
    id: r.id,
    name: r.name,
    initials: initials(r.name),
    stays: r.stays,
    nights: r.nights,
    paid: seesMoney ? money(r.paid) : '',
    last: shortDay(r.last, today),
    bar: (value(r) / max) * 100,
  }));
}

export function channelShares(stays: readonly ReportStay[]): ChannelShare[] {
  const count = new Map<Channel, number>();
  for (const s of stays) count.set(s.channel, (count.get(s.channel) ?? 0) + 1);
  return CHANNEL_ORDER.filter((c) => count.get(c)).map((c) => {
    const n = count.get(c) ?? 0;
    return { channel: c, label: CHANNEL_LABELS[c], n, pct: pctOf(n, stays.length) };
  });
}

/** `Directa 38 %, Booking.com 31 %`: what the bar says, for screen readers. */
export function sharesText(shares: readonly ChannelShare[]): string {
  return shares.map((s) => `${s.label} ${s.pct} %`).join(', ');
}

export function propertyShares(properties: readonly ReportProperty[], stays: readonly ReportStay[]): PropertyShare[] {
  return properties.map((p) => {
    const own = stays.filter((s) => s.propertyId === p.id);
    return { id: p.id, name: p.name, count: plural(own.length, 'estadía', 'estadías'), segments: channelShares(own) };
  });
}

export function leadByChannel(stays: readonly ReportStay[]): ChannelLead[] {
  return CHANNEL_ORDER.flatMap((c) => {
    const leads = stays.filter((s) => s.channel === c && s.lead !== null).map((s) => s.lead as number);
    return leads.length ? [{ channel: c, label: CHANNEL_LABELS[c], value: days(Math.round(average(leads))) }] : [];
  });
}

/** A guest can carry several tags, so the rows overlap. Highest spend first; by size for staff. */
export function tagRows(rows: readonly GuestRow[], seesMoney: boolean): TagRow[] {
  const tags = [...new Set(rows.flatMap((r) => r.tags))];
  const list = tags.map((tag) => {
    const guests = rows.filter((r) => r.tags.includes(tag));
    const paying = guests.filter((r) => r.paid > 0);
    const avg = average(paying.map((r) => r.paid));
    return { tag, guests: guests.length, back: pctOf(guests.filter((r) => r.stays >= 2).length, guests.length), avg };
  });
  list.sort((a, b) => (seesMoney ? b.avg - a.avg : 0) || b.guests - a.guests || a.tag.localeCompare(b.tag));
  const max = Math.max(1, ...list.map((t) => t.avg));
  return list.map((t) => ({
    tag: t.tag,
    guests: t.guests,
    back: `${t.back} %`,
    avg: t.avg ? money(t.avg) : '—',
    bar: (t.avg / max) * 100,
  }));
}
