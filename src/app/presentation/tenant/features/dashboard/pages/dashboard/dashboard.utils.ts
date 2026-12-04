/* Inicio, operación: built from design/lyhost (spec/dashboard/sections/05-home-operacion.html). */
import { Reservation } from '@/domain/shared/reservation/reservation.model';
import {
  Channel,
  channelOf,
  dateOf,
  dayNumber,
} from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';

/** The calendar's channels plus `mn`: a booking the team typed in, told apart from a direct LyHost one. */
export type HomeChannel = Channel | 'mn';

export interface HomeUnit {
  id: string;
  name: string;
}

export interface HomeProperty {
  id: string;
  name: string;
  city: string;
  units: HomeUnit[];
}

/** A stay seen from today: `start` is the night it begins (0 = tonight), `nights` how long it lasts. */
export interface HomeBooking {
  id: string;
  propertyId: string;
  unitId: string;
  guestId: string;
  guest: string;
  channel: HomeChannel;
  start: number;
  nights: number;
  pax: number;
  total: number;
  checkedIn: boolean;
  checkedOut: boolean;
}

export type MoveKind = 'arr' | 'dep';
export type HomeTab = 'all' | MoveKind;
export type TileKind = 'occ' | 'arr' | 'dep' | 'swap' | 'clean' | 'free';

export interface Move {
  id: string;
  kind: MoveKind;
  guest: string;
  guestId: string;
  channel: HomeChannel;
  /** `Booking.com` */
  channelName: string;
  /** The unit, and with more than one property in view, its property: `Hab. 101, Casa Laureles`. */
  place: string;
  /** `2 noches, 2 huéspedes`, for assistive tech; the screen shows `nights` and `pax` with icons. */
  stay: string;
  nights: number;
  pax: number;
  done: boolean;
  /** Set when the guest has stayed before: `Vuelve, 2.ª estadía`. */
  back: string;
  unit: string;
}

/** One block of the front desk: the departures or the arrivals, the pending ones first. */
export interface MoveGroup {
  kind: MoveKind;
  title: string;
  /** `hasta la 1:00 p. m.` */
  when: string;
  total: number;
  /** The rows on show: the pending ones (the first few, or all once expanded), then the registered ones when open. */
  rows: Move[];
  /** Pending moves past the cut, 0 when there are none. */
  extra: number;
  /** Rows shown before anything is opened; the ones after them were revealed by the person. */
  cut: number;
  /** Pending rows on show (`cut`, or all once expanded); the registered ones follow them. */
  pending: number;
  expanded: boolean;
  /** How many are already registered. */
  done: number;
  doneOpen: boolean;
}

export interface Tile {
  label: string;
  kind: TileKind;
  state: string;
  tip: string;
  bookingId: string | null;
}

export interface UnitGroup {
  id: string;
  name: string;
  tiles: Tile[];
}

export interface HeatCell {
  value: number;
  level: number;
  tip: string;
}

export interface HeatRow {
  label: string;
  total: boolean;
  cells: HeatCell[];
}

export interface HeatDay {
  dow: string;
  dn: number;
  weekend: boolean;
  today: boolean;
}

export interface ChannelRow {
  channel: HomeChannel;
  name: string;
  cells: string[];
  /** 0 to 1: this channel's share of the month's bookings, drawn under its name. */
  share: number;
}

export type TodoAction = 'arr' | 'dep' | 'res' | 'tur' | 'guest' | null;

export interface TodoItem {
  tone: 'warn' | 'info' | '';
  icon: string;
  title: string;
  sub: string;
  action: TodoAction;
  actionLabel: string;
  /** For `guest`: whose profile to open. */
  target?: string;
  /** Guests the item is about, drawn as a row of faces instead of a list of names. */
  people: string[];
  /** The full detail, for the tooltip. */
  hint: string;
}

export interface PulseItem {
  label: string;
  value: string;
  sub: string;
  lead: boolean;
  /** 0 to 100: tonight's occupancy, drawn as the ring. */
  meter: number | null;
  /** 0 to 1: how much of the day's arrivals or departures is already registered. */
  progress: number | null;
}

export const ARRIVAL_TIME = '3:00 p. m.';
export const DEPARTURE_TIME = '1:00 p. m.';
/** Estimated channel commission used for the "what direct bookings saved" note. */
export const CHANNEL_FEE = 0.15;

export const TILE_STATES: Readonly<Record<TileKind, string>> = {
  occ: 'Ocupada',
  arr: 'Llega hoy',
  dep: 'Sale hoy',
  swap: 'Sale y llega',
  clean: 'Por limpiar',
  free: 'Libre',
};

export const CHANNEL_NAMES: Readonly<Record<HomeChannel, { label: string; long: string }>> = {
  ly: { label: 'LyHost', long: 'LyHost directa' },
  mn: { label: 'Manual', long: 'Manual' },
  ab: { label: 'Airbnb', long: 'Airbnb' },
  bk: { label: 'Booking.com', long: 'Booking.com' },
  ot: { label: 'Otros', long: 'Otros canales' },
};

/** Channels that charge no commission: direct bookings and the ones the team typed in. */
const NO_FEE: ReadonlySet<HomeChannel> = new Set(['ly', 'mn']);
const CHANNELS: readonly HomeChannel[] = ['ly', 'mn', 'ab', 'bk', 'ot'];
/** Shown only when some booking came through them. */
const OPTIONAL_CHANNELS: ReadonlySet<HomeChannel> = new Set(['mn', 'ot']);
/** Pending moves shown per group before "Ver más". */
export const MOVES_VISIBLE = 5;
const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const DOW_LONG = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MON = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const MONTHS_LONG = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** Icon paths, as drawn in the design. */
export const TODO_ICONS = {
  arr: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3',
  dep: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  cal: 'M7 3v3M17 3v3M4 6h16v14H4zM4 10h16',
  back: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
  clean: 'M4 20h16M6 20V9l6-5 6 5v11M10 20v-5h4v5',
} as const;

const IN_STATUSES = new Set(['active', 'check-in', 'checked-in']);
const OUT_STATUSES = new Set(['finished', 'checked-out', 'finalizada']);
const CANCELLED = new Set(['cancelled', 'canceled', 'cancelada']);

const NUMBER = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** `$ 68.080.000` */
export function money(value: number): string {
  return `$ ${NUMBER.format(Math.round(value))}`;
}

/** `Ana, Luis y Marta`; past `max` names, `Ana, Luis y 3 más`. */
export function listNames(names: readonly string[], max = Infinity): string {
  if (names.length > max) return `${names.slice(0, max).join(', ')} y ${names.length - max} más`;
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;
}

/** `todas las propiedades` → `Todas las propiedades` */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Like the calendar's channel, with the bookings the team typed in kept apart from direct ones. */
export function homeChannel(source: string | undefined | null): HomeChannel {
  return (source ?? '').trim().toUpperCase() === 'MANUAL' ? 'mn' : channelOf(source);
}

/** `mié 18 nov` for the night `offset` days after `today`. */
export function dayLong(today: number, offset: number): string {
  const d = dateOf(today + offset);
  return `${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;
}

/** `Lunes 16 de noviembre` */
export function homeTitle(today: number): string {
  const d = dateOf(today);
  return `${DOW_LONG[d.getUTCDay()]} ${d.getUTCDate()} de ${MONTHS_LONG[d.getUTCMonth()]}`;
}

function statusOf(r: Reservation): string {
  return String(r.status ?? '').trim().toLowerCase().replaceAll('_', '-');
}

/** Cancelled stays and ones without dates do not count. */
export function toHomeBooking(r: Reservation, today: number, guest: string): HomeBooking | null {
  const status = statusOf(r);
  const from = dayNumber(r.checkIn);
  const to = dayNumber(r.checkOut);
  if (CANCELLED.has(status) || !r.unitId || !Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null;
  return {
    id: r.id,
    propertyId: r.propertyId,
    unitId: r.unitId,
    guestId: r.guestId,
    guest,
    channel: homeChannel(r.source),
    start: from - today,
    nights: to - from,
    pax: Number(r.guestsCount) || 1,
    total: Number(r.totalPrice) || 0,
    checkedIn: IN_STATUSES.has(status) || OUT_STATUSES.has(status) || !!r.checkInActualAt,
    checkedOut: OUT_STATUSES.has(status) || !!r.checkOutActualAt,
  };
}

const arrives = (b: HomeBooking) => b.start === 0;
const leaves = (b: HomeBooking) => b.start + b.nights === 0;
const staying = (b: HomeBooking) => b.start < 0 && b.start + b.nights > 0;
/** A stay that began before today is in the house even if nobody marked the check-in. */
const isIn = (b: HomeBooking) => b.start < 0 || b.checkedIn;

/**
 * How many stays each guest finished before today. A stay that ends today or overlaps the
 * one starting today (a change of room) is the same visit, not an earlier one.
 */
export function staysByGuest(bookings: readonly HomeBooking[]): Map<string, number> {
  const stays = new Map<string, number>();
  for (const b of bookings) {
    if (b.start + b.nights >= 0 || !b.guestId) continue;
    stays.set(b.guestId, (stays.get(b.guestId) ?? 0) + 1);
  }
  return stays;
}

export interface HomeSnapshot {
  units: number;
  arrivals: HomeBooking[];
  departures: HomeBooking[];
  occupied: number;
  occupancy: number;
  arrivalsDone: number;
  departuresDone: number;
  paxIn: number;
  unitsIn: number;
}

export function snapshot(properties: readonly HomeProperty[], bookings: readonly HomeBooking[]): HomeSnapshot {
  const units = properties.reduce((n, p) => n + p.units.length, 0);
  const arrivals = bookings.filter(arrives);
  const departures = bookings.filter(leaves);
  const tonight = new Set(bookings.filter((b) => b.start <= 0 && b.start + b.nights > 0).map((b) => b.unitId));
  const inHouse = bookings.filter((b) => staying(b) || (arrives(b) && isIn(b)) || (leaves(b) && !b.checkedOut));
  return {
    units,
    arrivals,
    departures,
    occupied: tonight.size,
    occupancy: units ? Math.round((tonight.size / units) * 100) : 0,
    arrivalsDone: arrivals.filter(isIn).length,
    departuresDone: departures.filter((b) => b.checkedOut).length,
    paxIn: inHouse.reduce((n, b) => n + b.pax, 0),
    unitsIn: new Set(inHouse.map((b) => b.unitId)).size,
  };
}

/* ---------- the units right now ---------- */

function tileOf(unit: HomeUnit, bookings: readonly HomeBooking[]): Tile {
  const mine = bookings.filter((b) => b.unitId === unit.id);
  const stay = mine.find(staying);
  const arr = mine.find(arrives);
  const dep = mine.find(leaves);
  const leaving = dep && !dep.checkedOut ? dep : undefined;

  let kind: TileKind = 'free';
  let who: HomeBooking | undefined;
  if (stay) [kind, who] = ['occ', stay];
  else if (leaving && arr) [kind, who] = ['swap', arr];
  else if (leaving) [kind, who] = ['dep', leaving];
  else if (arr) [kind, who] = [isIn(arr) ? 'occ' : 'arr', arr];
  else if (dep) [kind, who] = ['clean', dep];

  const names = kind === 'swap' && leaving && arr ? `${leaving.guest} sale y ${arr.guest} llega` : (who?.guest ?? '');
  const tip = [`${unit.name}: ${TILE_STATES[kind].toLowerCase()}`, names].filter(Boolean).join(', ');
  return { label: unit.name, kind, state: TILE_STATES[kind], tip, bookingId: who?.id ?? null };
}

export function unitGroups(properties: readonly HomeProperty[], bookings: readonly HomeBooking[]): UnitGroup[] {
  return properties.map((p) => ({ id: p.id, name: p.name, tiles: p.units.map((u) => tileOf(u, bookings)) }));
}

export function tileCounts(groups: readonly UnitGroup[]): Record<TileKind, number> {
  const counts: Record<TileKind, number> = { occ: 0, arr: 0, dep: 0, swap: 0, clean: 0, free: 0 };
  for (const g of groups) for (const t of g.tiles) counts[t.kind]++;
  return counts;
}

/* ---------- the day's timeline ---------- */

function ordinal(n: number): string {
  return `${n}.ª`;
}

export function buildMoves(
  bookings: readonly HomeBooking[],
  properties: readonly HomeProperty[],
  stays: ReadonlyMap<string, number>,
): Move[] {
  const multi = properties.length > 1;
  const propName = new Map(properties.map((p) => [p.id, p.name]));
  const unitName = new Map(properties.flatMap((p) => p.units.map((u) => [u.id, u.name] as const)));

  const move = (b: HomeBooking, kind: MoveKind): Move => {
    const unit = unitName.get(b.unitId) ?? 'Unidad';
    const visit = (stays.get(b.guestId) ?? 0) + 1;
    const property = multi ? propName.get(b.propertyId) : '';
    return {
      id: b.id,
      kind,
      guest: b.guest,
      guestId: b.guestId,
      channel: b.channel,
      channelName: CHANNEL_NAMES[b.channel].label,
      place: property ? `${unit}, ${property}` : unit,
      stay: `${plural(b.nights, 'noche', 'noches')}, ${plural(b.pax, 'huésped', 'huéspedes')}`,
      nights: b.nights,
      pax: b.pax,
      done: kind === 'arr' ? isIn(b) : b.checkedOut,
      back: kind === 'arr' && visit >= 2 ? `Vuelve, ${ordinal(visit)} estadía` : '',
      unit,
    };
  };

  // Departures go first: check-out closes at 1:00 p. m., arrivals start at 3:00 p. m.
  return [...bookings.filter(leaves).map((b) => move(b, 'dep')), ...bookings.filter(arrives).map((b) => move(b, 'arr'))];
}

const GROUP_HEAD: Readonly<Record<MoveKind, { title: string; when: string }>> = {
  dep: { title: 'Salidas', when: `hasta la ${DEPARTURE_TIME}` },
  arr: { title: 'Llegadas', when: `desde las ${ARRIVAL_TIME}` },
};

/**
 * The departures or the arrivals of the day: pending first, cut at `MOVES_VISIBLE` unless
 * `open` holds the kind, and the ones already registered folded unless it holds `<kind>-done`.
 * Moves in `keep` (registered on this screen just now) stay where they were, so the person sees them change.
 */
export function moveGroup(
  moves: readonly Move[],
  kind: MoveKind,
  open: ReadonlySet<string>,
  keep: ReadonlySet<string> = new Set(),
): MoveGroup {
  const mine = moves.filter((m) => m.kind === kind);
  const todo = mine.filter((m) => !m.done || keep.has(m.id));
  const done = mine.filter((m) => m.done && !keep.has(m.id));
  const expanded = open.has(kind);
  const doneOpen = open.has(`${kind}-done`);
  return {
    kind,
    ...GROUP_HEAD[kind],
    total: mine.length,
    rows: [...(expanded ? todo : todo.slice(0, MOVES_VISIBLE)), ...(doneOpen ? done : [])],
    extra: Math.max(0, todo.length - MOVES_VISIBLE),
    cut: Math.min(todo.length, MOVES_VISIBLE),
    pending: expanded ? todo.length : Math.min(todo.length, MOVES_VISIBLE),
    expanded,
    done: done.length,
    doneOpen,
  };
}

/* ---------- the next two weeks, night by night ---------- */

export const HEAT_NIGHTS = 14;

export function heatLevel(pct: number): number {
  return pct <= 0 ? 0 : Math.min(5, Math.ceil(pct / 20));
}

function heatRow(
  label: string,
  units: number,
  bookings: readonly HomeBooking[],
  today: number,
  total: boolean,
): HeatRow {
  const cells: HeatCell[] = [];
  for (let night = 0; night < HEAT_NIGHTS; night++) {
    const busy = new Set(
      bookings.filter((b) => b.start <= night && b.start + b.nights > night).map((b) => b.unitId),
    ).size;
    const value = units ? Math.round((busy / units) * 100) : 0;
    cells.push({
      value,
      level: heatLevel(value),
      tip: `${label}, noche del ${dayLong(today, night)}: ${busy} de ${units} unidades (${value} %)`,
    });
  }
  return { label, total, cells };
}

export function heatRows(properties: readonly HomeProperty[], bookings: readonly HomeBooking[], today: number): HeatRow[] {
  const rows = properties.map((p) =>
    heatRow(p.name, p.units.length, bookings.filter((b) => b.propertyId === p.id), today, false),
  );
  if (properties.length > 1) {
    const units = properties.reduce((n, p) => n + p.units.length, 0);
    rows.unshift(heatRow('Todas', units, bookings, today, true));
  }
  return rows;
}

export function heatDays(today: number): HeatDay[] {
  return Array.from({ length: HEAT_NIGHTS }, (_, i) => {
    const d = dateOf(today + i);
    const dow = d.getUTCDay();
    return { dow: DOW[dow], dn: d.getUTCDate(), weekend: dow === 5 || dow === 6, today: i === 0 };
  });
}

export interface HeatStat {
  label: string;
  value: string;
  sub: string;
}

/** Tonight, the weakest night ahead (from tomorrow on) and the Friday and Saturday average, from the top row. */
export function heatStats(row: HeatRow | undefined, days: readonly HeatDay[], today: number): HeatStat[] {
  if (!row) return [];
  const series = row.cells.map((c) => c.value);
  let low = 1;
  for (let i = 2; i < series.length; i++) if (series[i] < series[low]) low = i;
  const weekend = series.filter((_, i) => days[i]?.weekend);
  const avg = weekend.length ? Math.round(weekend.reduce((a, b) => a + b, 0) / weekend.length) : 0;
  return [
    { label: 'Esta noche', value: `${series[0]} %`, sub: 'de ocupación' },
    { label: 'La noche más floja', value: `${series[low]} %`, sub: dayLong(today, low) },
    { label: 'Viernes y sábado', value: `${avg} %`, sub: 'en promedio' },
  ];
}

/* ---------- channel mix this month ---------- */

export interface ChannelMix {
  count: number;
  head: string[];
  rows: ChannelRow[];
  aria: string;
  save: string;
}

/** Stays that arrive in the calendar month of `today`. */
export function monthBookings(bookings: readonly HomeBooking[], today: number): HomeBooking[] {
  const d = dateOf(today);
  return bookings.filter((b) => {
    const a = dateOf(today + b.start);
    return a.getUTCMonth() === d.getUTCMonth() && a.getUTCFullYear() === d.getUTCFullYear();
  });
}

export function channelMix(month: readonly HomeBooking[], monthName: string, seesMoney: boolean): ChannelMix {
  const count: Record<HomeChannel, number> = { ly: 0, mn: 0, ab: 0, bk: 0, ot: 0 };
  const revenue: Record<HomeChannel, number> = { ly: 0, mn: 0, ab: 0, bk: 0, ot: 0 };
  for (const b of month) {
    count[b.channel]++;
    revenue[b.channel] += b.total;
  }
  const n = month.length || 1;
  const pct = (c: HomeChannel) => Math.round((count[c] / n) * 100);
  const shown = CHANNELS.filter((c) => !OPTIONAL_CHANNELS.has(c) || count[c] > 0);

  const rows = shown.map((c) => {
    const cells = [`${count[c]} (${pct(c)} %)`];
    if (seesMoney) cells.push(money(revenue[c]), NO_FEE.has(c) ? 'Sin comisión' : money(revenue[c] * CHANNEL_FEE));
    return { channel: c, name: CHANNEL_NAMES[c].long, cells, share: count[c] / n };
  });

  const shares = shown.map((c) => `${CHANNEL_NAMES[c].label} ${pct(c)} %`).join(', ');
  const direct = count.ly + count.mn;

  const save = seesMoney
    ? `Las reservas directas de ${monthName} te ahorraron cerca de ${money((revenue.ly + revenue.mn) * CHANNEL_FEE)} en comisiones de canal (estimado al ${CHANNEL_FEE * 100} %).`
    : `${Math.round((direct / n) * 10)} de cada 10 reservas de ${monthName} llegaron directo, sin comisión de canal.`;

  return {
    count: month.length,
    head: seesMoney ? ['Reservas', 'Ingresos', 'Comisión est.'] : ['Reservas'],
    rows,
    aria: `Reservas de ${monthName} por canal: ${shares}`,
    save,
  };
}

/* ---------- pending items ---------- */

export interface TodoInput {
  snap: HomeSnapshot;
  counts: Record<TileKind, number>;
  moves: readonly Move[];
  unitName: (unitId: string) => string;
  /** Empty shifts this week, per property; `null` when the person cannot see shifts. */
  shiftGaps: readonly { name: string; gaps: number }[] | null;
}

export function todoItems({ snap, counts, moves, unitName, shiftGaps }: TodoInput): TodoItem[] {
  const items: TodoItem[] = [];
  const waiting = snap.arrivals.filter((b) => !isIn(b));
  if (waiting.length) {
    items.push({
      tone: 'warn',
      icon: TODO_ICONS.arr,
      title: plural(waiting.length, 'llegada sin check-in', 'llegadas sin check-in'),
      sub: `Desde las ${ARRIVAL_TIME}`,
      action: 'arr',
      actionLabel: 'Ver',
      people: waiting.map((b) => b.guest),
      hint: listNames(waiting.map((b) => b.guest)),
    });
  }
  const leaving = snap.departures.filter((b) => !b.checkedOut);
  if (leaving.length) {
    items.push({
      tone: 'warn',
      icon: TODO_ICONS.dep,
      title: plural(leaving.length, 'salida por registrar', 'salidas por registrar'),
      sub: `Hasta la ${DEPARTURE_TIME}`,
      action: 'dep',
      actionLabel: 'Ver',
      people: leaving.map((b) => b.guest),
      hint: listNames(leaving.map((b) => unitName(b.unitId))),
    });
  }
  const prep = counts.swap + counts.clean + counts.dep;
  if (prep) {
    const swaps = counts.swap ? `${plural(counts.swap, 'cambio', 'cambios')} de huésped el mismo día, ` : '';
    items.push({
      tone: '',
      icon: TODO_ICONS.clean,
      title: plural(prep, 'unidad por preparar hoy', 'unidades por preparar hoy'),
      sub: capitalize(`${swaps}limpieza antes de las ${ARRIVAL_TIME}`),
      action: null,
      actionLabel: '',
      people: [],
      hint: '',
    });
  }
  items.push(...shiftItem(shiftGaps), ...backItem(moves));
  return items;
}

function shiftItem(gaps: TodoInput['shiftGaps']): TodoItem[] {
  const list = (gaps ?? []).filter((g) => g.gaps > 0).sort((a, b) => b.gaps - a.gaps);
  const total = list.reduce((n, g) => n + g.gaps, 0);
  if (!total) return [];
  return [
    {
      tone: 'warn',
      icon: TODO_ICONS.cal,
      title: plural(total, 'turno sin cubrir esta semana', 'turnos sin cubrir esta semana'),
      sub: list.map((g) => `${g.name}: ${g.gaps}`).join(', '),
      action: 'tur',
      actionLabel: 'Turnos',
      people: [],
      hint: '',
    },
  ];
}

function backItem(moves: readonly Move[]): TodoItem[] {
  const backs = moves.filter((m) => m.kind === 'arr' && m.back);
  if (!backs.length) return [];
  const one = backs.length === 1;
  // One guest opens their profile; several open the arrivals, where each name leads to its own.
  const profile = one && !!backs[0].guestId;
  return [
    {
      tone: 'info',
      icon: TODO_ICONS.back,
      title: one ? '1 huésped vuelve hoy' : `${backs.length} huéspedes vuelven hoy`,
      sub: one ? 'Revisa sus notas antes de que llegue' : 'Revisa sus notas antes de que lleguen',
      action: profile ? 'guest' : 'arr',
      actionLabel: profile ? 'Ver perfil' : 'Ver llegadas',
      target: profile ? backs[0].guestId : undefined,
      people: backs.map((m) => m.guest),
      hint: listNames(backs.map((m) => m.guest)),
    },
  ];
}

/* ---------- the strip at the top ---------- */

export function pulseItems(
  snap: HomeSnapshot,
  month: readonly HomeBooking[],
  monthName: string,
  prep: number,
  seesMoney: boolean,
): PulseItem[] {
  const last: PulseItem = seesMoney
    ? {
        label: `Reservado en ${monthName}`,
        value: money(month.reduce((n, b) => n + b.total, 0)),
        sub: `${plural(month.length, 'reserva', 'reservas')} con llegada este mes`,
        lead: false,
        meter: null,
        progress: null,
      }
    : { label: 'Por preparar hoy', value: String(prep), sub: 'unidades que salen o cambian', lead: false, meter: null, progress: null };
  const share = (done: number, total: number) => (total ? done / total : 0);
  return [
    {
      label: 'Ocupación esta noche',
      value: `${snap.occupancy} %`,
      sub: `${snap.occupied} de ${plural(snap.units, 'unidad', 'unidades')}`,
      lead: true,
      meter: snap.occupancy,
      progress: null,
    },
    {
      label: 'Llegadas',
      value: String(snap.arrivals.length),
      sub: `${snap.arrivalsDone} con check-in`,
      lead: false,
      meter: null,
      progress: share(snap.arrivalsDone, snap.arrivals.length),
    },
    {
      label: 'Salidas',
      value: String(snap.departures.length),
      sub: `${snap.departuresDone} con check-out`,
      lead: false,
      meter: null,
      progress: share(snap.departuresDone, snap.departures.length),
    },
    {
      label: 'Huéspedes en casa',
      value: String(snap.paxIn),
      sub: `en ${plural(snap.unitsIn, 'unidad', 'unidades')}`,
      lead: false,
      meter: null,
      progress: null,
    },
    last,
  ];
}
