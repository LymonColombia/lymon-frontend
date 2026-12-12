import { AuditAction, AuditEntityType, AuditLogEntry } from '@/domain/tenant/audit-log/audit-log.model';
import { money } from '@/presentation/tenant/utils/format';

// ---------- Areas: the chips that narrow the log to one part of the business ----------

export type AreaKey = 'reservas' | 'huespedes' | 'propiedades' | 'equipo' | 'experiencias' | 'cuenta';

export interface Area {
  readonly key: AreaKey;
  readonly label: string;
  /** Marks the area's entries on the timeline's rail and on its filter chip, so one reads the other. */
  readonly icon: string;
  readonly types: readonly AuditEntityType[];
}

export const AREAS: readonly Area[] = [
  { key: 'reservas', label: 'Reservas', icon: 'bootstrapCalendar3', types: ['RESERVATION', 'CART', 'EXPERIENCE_PURCHASE'] },
  {
    key: 'huespedes',
    label: 'Huéspedes',
    icon: 'bootstrapPerson',
    types: ['GUEST', 'GUEST_NOTE', 'GUEST_EMAIL', 'GUEST_CATALOG_ITEM', 'GUEST_CATEGORY'],
  },
  {
    key: 'propiedades',
    label: 'Propiedades',
    icon: 'bootstrapHouseDoor',
    types: ['PROPERTY', 'UNIT', 'UNIT_RATING', 'SUPPLIER'],
  },
  { key: 'equipo', label: 'Equipo', icon: 'bootstrapPeople', types: ['USER', 'SHIFT', 'INCIDENT_REPORT'] },
  { key: 'experiencias', label: 'Experiencias', icon: 'bootstrapCompass', types: ['EXPERIENCE'] },
  { key: 'cuenta', label: 'Cuenta', icon: 'bootstrapShieldLock', types: ['AUTH', 'TENANT'] },
];

const AREA_BY_TYPE = new Map<string, Area>(AREAS.flatMap((a) => a.types.map((t) => [t, a] as const)));
export const AREA_KEYS = new Set<string>(AREAS.map((a) => a.key));

const OTHER_AREA = { label: 'Otros', icon: 'bootstrapShieldLock' } as const;

export function areaLabel(type: AuditEntityType): string {
  return AREA_BY_TYPE.get(type)?.label ?? OTHER_AREA.label;
}

export function areaIcon(type: AuditEntityType): string {
  return AREA_BY_TYPE.get(type)?.icon ?? OTHER_AREA.icon;
}

// ---------- Periods ----------

export type PeriodKey = 'todo' | 'hoy' | '7d' | '30d' | 'fechas';

export const PERIODS: readonly { key: PeriodKey; label: string }[] = [
  { key: 'todo', label: 'Siempre' },
  { key: 'hoy', label: 'Hoy' },
  { key: '7d', label: '7 días' },
  { key: '30d', label: '30 días' },
  { key: 'fechas', label: 'Fechas' },
];
export const PERIOD_KEYS = new Set<string>(PERIODS.map((p) => p.key));

/** Days before today each rolling period reaches back, today included. */
const PERIOD_DAYS: Partial<Record<PeriodKey, number>> = { hoy: 0, '7d': 6, '30d': 29 };

const MS_PER_DAY = 86_400_000;

const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** `yyyy-mm-dd` read as a local day, the way `<input type="date">` hands it over. */
function parseDay(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** The ISO bounds a period asks the API for; `fechas` takes the two picked days, both inclusive. */
export function periodRange(period: PeriodKey, now: Date, from = '', to = ''): { dateFrom?: string; dateTo?: string } {
  const back = PERIOD_DAYS[period];
  if (back !== undefined) {
    const start = startOfDay(now);
    start.setDate(start.getDate() - back);
    return { dateFrom: start.toISOString() };
  }
  if (period !== 'fechas') return {};
  const fromDay = parseDay(from);
  const toDay = parseDay(to);
  if (toDay) toDay.setHours(23, 59, 59, 999);
  return { dateFrom: fromDay?.toISOString(), dateTo: toDay?.toISOString() };
}

// ---------- The sentence: who did what to which record ----------

/** danger: something was undone or lost; done: a stay or a payment moved forward; plain: the rest. */
export type Tone = 'plain' | 'danger' | 'done';

interface ActionCopy {
  readonly verb: string;
  /** What follows the verb: before the record's name, and in place of it when there is none. */
  readonly noun?: readonly [withName: string, withoutName: string];
  /** The verb when the actor acted on their own account ("cambió su contraseña"). */
  readonly self?: string;
  readonly tone?: Tone;
}

const PROPERTY = ['la propiedad', 'una propiedad'] as const;
const UNIT = ['la habitación', 'una habitación'] as const;
const INCIDENT = ['la novedad', 'una novedad'] as const;
const RESERVATION = ['la reserva de', 'una reserva'] as const;
const SHIFT = ['el turno', 'un turno'] as const;
const SUPPLIER = ['el proveedor', 'un proveedor'] as const;
const EXPERIENCE = ['la experiencia', 'una experiencia'] as const;
const OF_GUEST = ['de', 'de un huésped'] as const;
const PREFERENCE = ['la preferencia', 'una preferencia'] as const;
const CATEGORY = ['la categoría de huésped', 'una categoría de huésped'] as const;
const DANGER: Tone = 'danger';
const DONE: Tone = 'done';

const ACTION_COPY: Record<AuditAction, ActionCopy> = {
  AUTH_LOGIN: { verb: 'inició sesión' },
  TENANT_REGISTERED: { verb: 'creó la cuenta', noun: ['', ''] },
  TENANT_PROFILE_UPDATED: { verb: 'actualizó los datos de la cuenta' },
  USER_INVITED: { verb: 'invitó', noun: ['a', 'a una persona al equipo'] },
  USER_PASSWORD_CHANGED: { verb: 'cambió la contraseña', noun: ['de', 'de una persona del equipo'], self: 'cambió su contraseña' },
  USER_EMAIL_VERIFIED: {
    verb: 'verificó el correo',
    noun: ['de', 'de una persona del equipo'],
    self: 'verificó su correo',
    tone: DONE,
  },
  USER_UPDATED: { verb: 'actualizó el perfil', noun: ['de', 'de una persona del equipo'], self: 'actualizó su perfil' },
  PROPERTY_CREATED: { verb: 'creó', noun: PROPERTY },
  PROPERTY_UPDATED: { verb: 'actualizó', noun: PROPERTY },
  PROPERTY_DELETED: { verb: 'eliminó', noun: PROPERTY, tone: DANGER },
  UNIT_CREATED: { verb: 'creó', noun: UNIT },
  UNIT_UPDATED: { verb: 'actualizó', noun: UNIT },
  UNIT_DELETED: { verb: 'eliminó', noun: UNIT, tone: DANGER },
  INCIDENT_REPORT_CREATED: { verb: 'registró', noun: INCIDENT },
  INCIDENT_REPORT_UPDATED: { verb: 'actualizó', noun: INCIDENT },
  INCIDENT_REPORT_DELETED: { verb: 'eliminó', noun: INCIDENT, tone: DANGER },
  RESERVATION_CREATED: { verb: 'creó', noun: RESERVATION },
  RESERVATION_CONFIRMED: { verb: 'confirmó', noun: RESERVATION, tone: DONE },
  RESERVATION_UPDATED: { verb: 'modificó', noun: RESERVATION },
  RESERVATION_CANCELLED: { verb: 'canceló', noun: RESERVATION, tone: DANGER },
  RESERVATION_CHECKED_IN: { verb: 'registró la llegada', noun: OF_GUEST, tone: DONE },
  RESERVATION_CHECKED_OUT: { verb: 'registró la salida', noun: OF_GUEST, tone: DONE },
  RESERVATION_NO_SHOW: { verb: 'marcó como no presentada', noun: RESERVATION, tone: DANGER },
  RESERVATION_PAID: { verb: 'registró el pago', noun: ['de la reserva de', 'de una reserva'], tone: DONE },
  SHIFT_CREATED: { verb: 'creó', noun: SHIFT },
  SHIFT_UPDATED: { verb: 'actualizó', noun: SHIFT },
  SHIFT_DELETED: { verb: 'eliminó', noun: SHIFT, tone: DANGER },
  SUPPLIER_CREATED: { verb: 'creó', noun: SUPPLIER },
  SUPPLIER_UPDATED: { verb: 'actualizó', noun: SUPPLIER },
  SUPPLIER_DELETED: { verb: 'eliminó', noun: SUPPLIER, tone: DANGER },
  EXPERIENCE_CREATED: { verb: 'creó', noun: EXPERIENCE },
  EXPERIENCE_UPDATED: { verb: 'actualizó', noun: EXPERIENCE },
  EXPERIENCE_DELETED: { verb: 'eliminó', noun: EXPERIENCE, tone: DANGER },
  EXPERIENCE_PURCHASED: { verb: 'compró', noun: EXPERIENCE, tone: DONE },
  CART_CHECKED_OUT: { verb: 'pagó su carrito', tone: DONE },
  UNIT_RATING_CREATED: { verb: 'calificó', noun: UNIT },
  GUEST_NOTE_CREATED: { verb: 'agregó una nota', noun: ['a', 'a un huésped'] },
  GUEST_NOTE_UPDATED: { verb: 'editó una nota', noun: OF_GUEST },
  GUEST_NOTE_DELETED: { verb: 'eliminó una nota', noun: OF_GUEST, tone: DANGER },
  GUEST_NOTE_PIN_TOGGLED: { verb: 'fijó o desfijó una nota', noun: OF_GUEST },
  GUEST_TAGS_ASSIGNED: { verb: 'cambió las etiquetas', noun: OF_GUEST },
  GUEST_CATEGORIES_ASSIGNED: { verb: 'cambió las categorías', noun: OF_GUEST },
  GUEST_CATEGORY_CREATED: { verb: 'creó', noun: CATEGORY },
  GUEST_CATEGORY_UPDATED: { verb: 'editó', noun: CATEGORY },
  GUEST_CATEGORY_DELETED: { verb: 'eliminó', noun: CATEGORY, tone: DANGER },
  GUEST_PREFERENCES_SAVED: { verb: 'guardó las preferencias', noun: OF_GUEST },
  GUEST_MESSAGE_SENT: { verb: 'le escribió', noun: ['a', 'a un huésped'] },
  GUEST_MESSAGE_INBOUND_RECEIVED: { verb: 'recibió un mensaje', noun: OF_GUEST },
  GUEST_MESSAGE_DELIVERY_STATUS_UPDATED: { verb: 'actualizó la entrega de un mensaje', noun: ['a', 'a un huésped'] },
  GUEST_CATALOG_ITEM_CREATED: { verb: 'creó', noun: PREFERENCE },
  GUEST_CATALOG_ITEM_UPDATED: { verb: 'editó', noun: PREFERENCE },
  GUEST_CATALOG_ITEM_DELETED: { verb: 'eliminó', noun: PREFERENCE, tone: DANGER },
  GUEST_CATALOG_ITEM_TOGGLED: { verb: 'activó o desactivó', noun: PREFERENCE },
};

export interface Sentence {
  readonly actor: string;
  /** What happened, set as the line's chip ("canceló"). */
  readonly verb: string;
  /** What joins the verb to the name ("la reserva de"); empty when the verb stands alone. */
  readonly link: string;
  /** The record's name, set apart in the sentence; null when the verb already says it all. */
  readonly name: string | null;
  readonly tone: Tone;
}

export function actorName(entry: Pick<AuditLogEntry, 'userName' | 'userEmail'>): string {
  return entry.userName?.trim() || entry.userEmail?.trim() || 'Alguien';
}

/** "Marta Ortiz", "canceló", "la reserva de", "Lucía Restrepo": the line a person reads instead of a code. */
export function describe(entry: AuditLogEntry): Sentence {
  const actor = actorName(entry);
  const copy = ACTION_COPY[entry.action] as ActionCopy | undefined;
  if (!copy) {
    // an action newer than this client still reads, in the API's own words
    return { actor, verb: String(entry.action).toLowerCase().replaceAll('_', ' '), link: '', name: null, tone: 'plain' };
  }
  const tone = copy.tone ?? 'plain';
  if (copy.self && entry.entityId && entry.entityId === entry.userId) {
    return { actor, verb: copy.self, link: '', name: null, tone };
  }
  if (!copy.noun) return { actor, verb: copy.verb, link: '', name: null, tone };

  const [withName, withoutName] = copy.noun;
  const name = entry.entityName?.trim() || invitedEmail(entry);
  if (name) return { actor, verb: copy.verb, link: withName, name, tone };
  return { actor, verb: copy.verb, link: withoutName, name: null, tone };
}

function invitedEmail(entry: AuditLogEntry): string | null {
  const email = entry.metadata?.['invitedEmail'];
  return entry.action === 'USER_INVITED' && typeof email === 'string' ? email : null;
}

// ---------- The detail: what changed, and the facts behind the line ----------

export interface DetailRow {
  readonly label: string;
  /** A plain fact. */
  readonly value?: string;
  /** A change, shown as before and after. */
  readonly before?: string;
  readonly after?: string;
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Nombre',
  fullName: 'Nombre',
  title: 'Título',
  description: 'Descripción',
  price: 'Precio',
  pricePerNight: 'Precio por noche',
  totalPrice: 'Total',
  maxGuests: 'Huéspedes máximos',
  standardGuests: 'Huéspedes incluidos',
  guestsCount: 'Huéspedes',
  inventoryCount: 'Inventario',
  bathroomsCount: 'Baños',
  amenities: 'Comodidades',
  status: 'Estado',
  checkIn: 'Llegada',
  checkOut: 'Salida',
  startDate: 'Inicio',
  endDate: 'Fin',
  startHour: 'Hora de inicio',
  endHour: 'Hora de fin',
  address: 'Dirección',
  city: 'Ciudad',
  email: 'Correo',
  phone: 'Teléfono',
  roles: 'Roles',
  tags: 'Etiquetas',
  note: 'Nota',
  isActive: 'Activa',
  isPinned: 'Fijada',
  nit: 'NIT',
  contactEmail: 'Correo de contacto',
  reason: 'Motivo',
  refundAmount: 'Reembolso',
  refundRequestId: 'Solicitud de reembolso',
  rate: 'Calificación',
  invitedEmail: 'Correo invitado',
  changedFields: 'Campos cambiados',
  before: 'Antes',
  after: 'Después',
};

/** Keys the sentence already says, or that only repeat an id. */
const SKIPPED_KEYS = new Set(['unitId', 'invitedEmail']);
const MONEY_KEY = /price|amount|total/i;
/** Looks like a date or a timestamp; Date.parse then decides whether it really is one. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T|$)/;
const isIsoDate = (value: string): boolean => ISO_DATE.test(value) && !Number.isNaN(Date.parse(value));
const NUMBER = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
const EMPTY = 'Sin valor';

export function fieldLabel(key: string): string {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  const words = key.replaceAll(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function formatValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return EMPTY;
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (typeof value === 'number') return MONEY_KEY.test(key) ? money(value) : NUMBER.format(value);
  if (typeof value === 'string') return isIsoDate(value) ? shortDate(value) : value;
  if (Array.isArray(value)) return value.length ? value.map((v) => formatValue(key, v)).join(', ') : EMPTY;
  return Object.entries(value as Record<string, unknown>)
    .map(([k, v]) => `${fieldLabel(k)}: ${formatValue(k, v)}`)
    .join(', ');
}

const isChange = (value: unknown): value is { before: unknown; after: unknown } =>
  typeof value === 'object' && value !== null && 'before' in value && 'after' in value;

/** Before and after for every field the update touched, from the snapshots the API keeps. */
function snapshotRows(entry: AuditLogEntry): DetailRow[] {
  const before = entry.previousValue ?? {};
  const after = entry.newValue ?? {};
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return keys.map((key) => ({
    label: fieldLabel(key),
    before: formatValue(key, before[key]),
    after: formatValue(key, after[key]),
  }));
}

function metadataRows(entry: AuditLogEntry, hasSnapshot: boolean): DetailRow[] {
  return Object.entries(entry.metadata ?? {}).flatMap(([key, value]): DetailRow[] => {
    if (SKIPPED_KEYS.has(key)) return [];
    // the snapshots already list each changed field with its values
    if (key === 'changedFields' && hasSnapshot) return [];
    if (key === 'changedFields' && Array.isArray(value)) {
      return [{ label: fieldLabel(key), value: value.map((f) => fieldLabel(String(f))).join(', ') }];
    }
    if (isChange(value)) {
      return [{ label: fieldLabel(key), before: formatValue(key, value.before), after: formatValue(key, value.after) }];
    }
    return [{ label: fieldLabel(key), value: formatValue(key, value) }];
  });
}

/** What the update changed first, then the facts the API recorded with it. */
export function detailRows(entry: AuditLogEntry): DetailRow[] {
  const changes = snapshotRows(entry);
  const rows = [...changes, ...metadataRows(entry, changes.length > 0)];
  if (entry.userName && entry.userEmail) rows.push({ label: 'Correo', value: entry.userEmail });
  if (entry.ipAddress) rows.push({ label: 'IP', value: entry.ipAddress });
  return rows;
}

// ---------- Time ----------

const TIME = new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit' });
const WEEKDAY = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
const WEEKDAY_YEAR = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const SHORT_DATE = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
const FULL = new Intl.DateTimeFormat('es-CO', { dateStyle: 'full', timeStyle: 'medium' });

export const timeOf = (iso: string): string => TIME.format(new Date(iso));
export const fullDate = (iso: string): string => capitalize(FULL.format(new Date(iso)));
// a bare day is the hotel's day, read locally; new Date would take it as UTC and show the day before
const shortDate = (iso: string): string => SHORT_DATE.format(parseDay(iso) ?? new Date(iso));

const dayKey = (d: Date): string => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function dayLabel(date: Date, now: Date): string {
  const today = startOfDay(now);
  const diff = Math.round((today.getTime() - startOfDay(date).getTime()) / MS_PER_DAY);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Ayer';
  const format = date.getFullYear() === now.getFullYear() ? WEEKDAY : WEEKDAY_YEAR;
  return capitalize(format.format(date));
}

export interface DayGroup<T> {
  readonly key: string;
  readonly label: string;
  readonly items: readonly T[];
}

/** Consecutive entries of the same local day, in the order the API sent them (newest first). */
export function groupByDay<T extends { createdAt: string }>(items: readonly T[], now: Date): DayGroup<T>[] {
  const groups: { key: string; label: string; items: T[] }[] = [];
  for (const item of items) {
    const date = new Date(item.createdAt);
    const key = dayKey(date);
    const last = groups.at(-1);
    if (last?.key === key) last.items.push(item);
    else groups.push({ key, label: dayLabel(date, now), items: [item] });
  }
  return groups;
}
