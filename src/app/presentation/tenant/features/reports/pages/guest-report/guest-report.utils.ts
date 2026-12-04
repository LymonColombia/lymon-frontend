/* Guest report, built from design/lyhost (spec/dashboard/sections/13-reportes-huespedes.html). */
import { PlanType } from '@/domain/tenant/auth/auth.model';
import { Reservation } from '@/domain/shared/reservation/reservation.model';
import { dateOf, dayNumber } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';
import { CHANNEL_NAMES, HOME_CHANNELS, HomeChannel, homeChannel } from '@/presentation/tenant/utils/channel';
import { money, plural } from '@/presentation/tenant/utils/format';

/** The report looks back one year from today. */
const WINDOW_DAYS = 365;
const TOP_LIMIT = 10;
/** 1, 2, 3 and "4 o más": the last bucket holds every guest who stayed that often or more. */
export const LOYALTY_BUCKETS = 4;
/** The ring is drawn with `pathLength` 100, so an arc's length is its share. */
const RING_LENGTH = 100;
/** The gap left between two arcs, in ring units. */
const ARC_GAP = 1;
/** A guest "comes back" from their second stay in the window. */
const RETURNING_MIN_STAYS = 2;
/** What a figure says when there is nothing to work it out from. */
const NO_DATA = 'Sin datos';
/** The name shown for a stay with no guest record and no name on the booking. */
const UNKNOWN_GUEST = 'Huésped';

export type ReportSort = 'paid' | 'stays';

/** One stay, in days since the epoch. `lead` is how many days before arrival it was booked. */
export interface ReportStay {
  id: string;
  guestId: string;
  guest: string;
  propertyId: string;
  channel: HomeChannel;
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

/** A piece of a support line: the figure set apart from the words around it. */
export interface Fact {
  /** Empty when the piece is words only. */
  figure: string;
  text: string;
}

export interface Kpi {
  label: string;
  value: string;
  sub: Fact[];
  /** 0 to 1 when the figure is a share, drawn as a bar under it. */
  bar: number | null;
}

/** Guests by how many times they stayed: 1, 2, 3, then everyone past that. */
export interface LoyaltyBucket {
  label: string;
  n: number;
  /** Share of the guests, rounded for reading. */
  pct: number;
  /** Where its arc starts and how long it runs, on a ring of 100. */
  start: number;
  arc: number;
  /** The arc as a `stroke-dasharray`, a hair short so neighbours stay apart. */
  dash: string;
}

/** The report's opening: the figures, then guests by how often they stayed. */
export interface ReportSummary {
  figures: Kpi[];
  guests: number;
  loyalty: LoyaltyBucket[];
}

export interface TopRow {
  rank: number;
  id: string;
  name: string;
  stays: number;
  nights: number;
  paid: string;
  last: string;
}

export interface ChannelShare {
  channel: HomeChannel;
  label: string;
  n: number;
  pct: number;
  /** Average days between the booking and the arrival, or `Sin datos` when no booking date is known. */
  lead: string;
}

export interface PropertyShare {
  id: string;
  name: string;
  count: string;
  segments: ChannelShare[];
  /** What the bar says, for screen readers. */
  text: string;
}

export interface TagRow {
  tag: string;
  guests: number;
  back: string;
  avg: string;
}

const CANCELLED = new Set(['cancelled', 'canceled', 'cancelada']);
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Reports start at LyHost Plus. The trial opens every module; an unknown plan is not blocked. */
export function reportsUnlocked(plan: PlanType | null): boolean {
  return plan !== 'LYMON_ONE';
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

/** Average days between booking and arrival, or `Sin datos` when no booking date is known. */
function meanLead(stays: readonly ReportStay[]): string {
  const leads = stays.flatMap((s) => (s.lead === null ? [] : [s.lead]));
  return leads.length ? days(Math.round(average(leads))) : NO_DATA;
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
    channel: homeChannel(r.source),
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
    // a guest with no record is told apart by name; with no name either, each stay stands alone,
    // so unnamed bookings never add up to one guest who keeps coming back
    const key = s.guestId || (s.guest ? `name:${s.guest.toLowerCase()}` : `stay:${s.id}`);
    let row = rows.get(key);
    if (!row) {
      row = { id: s.guestId, name: s.guest || UNKNOWN_GUEST, stays: 0, nights: 0, paid: 0, last: s.start, tags: [...(tagsOf.get(s.guestId) ?? [])] };
      rows.set(key, row);
    }
    row.stays++;
    row.nights += s.nights;
    if (s.end <= today) row.paid += s.total;
    row.last = Math.max(row.last, s.start);
  }
  return [...rows.values()];
}

export function loyalty(rows: readonly GuestRow[]): LoyaltyBucket[] {
  const counts = Array.from({ length: LOYALTY_BUCKETS }, () => 0);
  for (const r of rows) counts[Math.min(r.stays, LOYALTY_BUCKETS) - 1]++;
  const total = rows.length;
  let start = 0;
  return counts.map((n, i) => {
    const arc = total ? (n / total) * 100 : 0;
    const bucket = {
      label: i === LOYALTY_BUCKETS - 1 ? `${LOYALTY_BUCKETS} o más` : plural(i + 1, 'estadía', 'estadías'),
      n,
      pct: pctOf(n, total),
      start,
      arc,
      // a lone arc closes the ring; a sliver under the gap draws nothing rather than a negative dash
      dash: `${arc < RING_LENGTH ? Math.max(0, arc - ARC_GAP) : RING_LENGTH} ${RING_LENGTH}`,
    };
    start += arc;
    return bucket;
  });
}

/** Who comes back sits next to how many guests there are, because it says whether the business keeps them. */
export function reportSummary(rows: readonly GuestRow[], stays: readonly ReportStay[], seesMoney: boolean): ReportSummary {
  const back = rows.filter((r) => r.stays >= RETURNING_MIN_STAYS).length;
  const backPct = pctOf(back, rows.length);
  const paying = rows.filter((r) => r.paid > 0);
  const guestsSub: Fact[] = [{ figure: String(stays.length), text: stays.length === 1 ? 'estadía' : 'estadías' }];
  if (rows.length) guestsSub.push({ figure: decimal(stays.length / rows.length), text: 'por huésped' });

  const figures: Kpi[] = [
    { label: 'Huéspedes', value: String(rows.length), sub: guestsSub, bar: null },
    {
      label: 'Vuelven',
      value: `${backPct} %`,
      sub: [{ figure: String(back), text: `con ${RETURNING_MIN_STAYS} o más estadías` }],
      bar: backPct / 100,
    },
  ];
  if (seesMoney) {
    figures.push({
      label: 'Gasto por huésped',
      value: paying.length ? money(average(paying.map((r) => r.paid))) : NO_DATA,
      sub: [{ figure: '', text: 'Solo estadías ya terminadas' }],
      bar: null,
    });
  }
  figures.push({ label: 'Anticipación media', value: meanLead(stays), sub: [{ figure: '', text: 'Entre la reserva y la llegada' }], bar: null });

  return { figures, guests: rows.length, loyalty: loyalty(rows) };
}

/** The best guests, by money spent or by how many times they came. Ties go to the other measure. */
export function topGuests(rows: readonly GuestRow[], sort: ReportSort, today: number, seesMoney: boolean): TopRow[] {
  const top = [...rows]
    .sort((a, b) => (sort === 'paid' ? b.paid - a.paid || b.stays - a.stays : b.stays - a.stays || b.paid - a.paid))
    .slice(0, TOP_LIMIT);
  return top.map((r, i) => ({
    rank: i + 1,
    id: r.id,
    name: r.name,
    stays: r.stays,
    nights: r.nights,
    paid: seesMoney ? money(r.paid) : '',
    last: shortDay(r.last, today),
  }));
}

/** Each channel's share of the stays and how far ahead its guests book. */
export function channelShares(stays: readonly ReportStay[]): ChannelShare[] {
  return HOME_CHANNELS.flatMap((c) => {
    const own = stays.filter((s) => s.channel === c);
    if (!own.length) return [];
    return [{ channel: c, label: CHANNEL_NAMES[c].long, n: own.length, pct: pctOf(own.length, stays.length), lead: meanLead(own) }];
  });
}

/** `LyHost directa 38 %, Booking.com 31 %`: what the bar says, for screen readers. */
export function sharesText(shares: readonly ChannelShare[]): string {
  return shares.map((s) => `${s.label} ${s.pct} %`).join(', ');
}

export function propertyShares(properties: readonly ReportProperty[], stays: readonly ReportStay[]): PropertyShare[] {
  return properties.map((p) => {
    const own = stays.filter((s) => s.propertyId === p.id);
    const segments = channelShares(own);
    return { id: p.id, name: p.name, count: plural(own.length, 'estadía', 'estadías'), segments, text: segments.length ? sharesText(segments) : 'Sin estadías' };
  });
}

/** A guest can carry several tags, so the rows overlap. Highest spend first; by size for staff. */
export function tagRows(rows: readonly GuestRow[], seesMoney: boolean): TagRow[] {
  const tags = [...new Set(rows.flatMap((r) => r.tags))];
  const list = tags.map((tag) => {
    const guests = rows.filter((r) => r.tags.includes(tag));
    const paying = guests.filter((r) => r.paid > 0);
    const avg = average(paying.map((r) => r.paid));
    return { tag, guests: guests.length, back: pctOf(guests.filter((r) => r.stays >= RETURNING_MIN_STAYS).length, guests.length), avg };
  });
  list.sort((a, b) => (seesMoney ? b.avg - a.avg : 0) || b.guests - a.guests || a.tag.localeCompare(b.tag));
  return list.map((t) => ({
    tag: t.tag,
    guests: t.guests,
    back: `${t.back} %`,
    avg: t.avg ? money(t.avg) : NO_DATA,
  }));
}
