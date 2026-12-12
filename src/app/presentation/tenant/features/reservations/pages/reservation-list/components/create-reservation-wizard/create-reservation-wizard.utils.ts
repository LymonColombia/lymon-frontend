/** Pure helpers of the "Nueva reserva" side panel (design: LyHost Dashboard › Reservas). */

export const STEPS = ['Huésped', 'Estadía', 'Resumen'] as const;

export type DocType = 'CC' | 'CE' | 'PA' | 'TI';

export const DOC_TYPES: readonly { v: DocType; label: string; short: string; ph: string; mode: string }[] = [
  { v: 'CC', label: 'Cédula', short: 'Cédula', ph: '1020448315', mode: 'numeric' },
  { v: 'CE', label: 'Cédula de extranjería', short: 'C. extranjería', ph: '912345', mode: 'numeric' },
  { v: 'PA', label: 'Pasaporte', short: 'Pasaporte', ph: 'AB1234567', mode: 'text' },
  { v: 'TI', label: 'Tarjeta de identidad', short: 'T. identidad', ph: '1012345678', mode: 'numeric' },
];

export const docTypeOf = (v: DocType) => DOC_TYPES.find((d) => d.v === v) ?? DOC_TYPES[0];

export interface Companion {
  id: number;
  name: string;
  docType: DocType;
  doc: string;
  minor: boolean;
}

export interface ReservationForm {
  docType: DocType;
  doc: string;
  /** Lookup finished: `guestId` set means the guest was found. */
  looked: boolean;
  guestId: string;
  guest: string;
  email: string;
  phone: string;
  propertyId: string;
  unitId: string;
  checkIn: string;
  checkOut: string;
  companions: Companion[];
  notes: string;
}

export const EMPTY_FORM: ReservationForm = {
  docType: 'CC',
  doc: '',
  looked: false,
  guestId: '',
  guest: '',
  email: '',
  phone: '',
  propertyId: '',
  unitId: '',
  checkIn: '',
  checkOut: '',
  companions: [],
  notes: '',
};

export type ReservationErrors = Partial<Record<'doc' | 'guest' | 'email' | 'date' | 'unit' | 'pax', string>> &
  Record<`comp_${number}`, string>;

/** One `@`, something before it, and a dot inside the domain; no spaces. */
export function isEmail(value: string): boolean {
  const [user, domain, extra] = value.split('@');
  if (extra !== undefined || !user || !domain || /\s/.test(value)) return false;
  const dot = domain.lastIndexOf('.');
  return dot > 0 && dot < domain.length - 1;
}

/** Document number without dots, spaces or dashes, as people type it. */
export const docKey = (doc: string) => doc.replace(/[\s.-]/g, '');

/** `1020448315` → `1.020.448.315`; passports stay as typed. */
export function fmtDoc(type: DocType, doc: string): string {
  if (type === 'PA') return doc.trim();
  const key = docKey(doc);
  const groups: string[] = [];
  for (let end = key.length; end > 0; end -= 3) groups.unshift(key.slice(Math.max(0, end - 3), end));
  return groups.join('.');
}

/** Whole nights between two `YYYY-MM-DD` dates (0 when either is missing). */
export function nightsBetween(checkIn: string, checkOut: string): number {
  if (!checkIn || !checkOut) return 0;
  const ms = Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.round(ms / 86_400_000) : 0;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || '?';

/** `2026-12-15` → `mar, 15 dic`. */
export const dayLong = (iso: string) =>
  iso
    ? new Date(`${iso}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' })
    : '—';

export const money = (n: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n);

/** Errors of one step; `today` and `maxGuests` come from the caller so this stays pure. */
export function validateStep(step: number, f: ReservationForm, today: string, maxGuests: number | null): ReservationErrors {
  if (step === 0) return validateGuest(f);
  if (step === 1) return validateStay(f, today, maxGuests);
  return {};
}

function docError(doc: string): string | undefined {
  const key = docKey(doc);
  if (key.length < 5) return doc.trim() ? 'Revisa el número: está incompleto.' : 'Escribe el número de documento.';
  if (!/^[A-Za-z0-9]{5,15}$/.test(key)) return 'Usa solo letras y números, hasta 15.';
  return undefined;
}

function validateGuest(f: ReservationForm): ReservationErrors {
  const e: ReservationErrors = {};
  const doc = docError(f.doc);
  if (doc) e.doc = doc;
  if (doc || !f.looked || f.guestId) return e;

  if (f.guest.trim().split(/\s+/).length < 2) e.guest = 'Escribe nombre y apellido.';
  const email = f.email.trim();
  if (!email) e.email = 'Escribe el correo: ahí le llega la confirmación.';
  else if (!isEmail(email)) e.email = 'Revisa el correo.';
  return e;
}

function dateError(f: ReservationForm, today: string): string | undefined {
  if (!f.checkIn) return 'Elige la fecha de check-in.';
  if (f.checkIn < today) return 'El check-in no puede ser antes de hoy.';
  if (nightsBetween(f.checkIn, f.checkOut) < 1) return 'El check-out debe ser al menos un día después del check-in.';
  return undefined;
}

function validateStay(f: ReservationForm, today: string, maxGuests: number | null): ReservationErrors {
  const e: ReservationErrors = {};
  const date = dateError(f, today);
  if (date) e.date = date;
  if (!f.unitId) e.unit = 'Elige una habitación.';
  if (maxGuests && 1 + f.companions.length > maxGuests) {
    const cap = plural(maxGuests, 'persona', 'personas');
    e.pax = `Esta habitación recibe hasta ${cap}. Quita acompañantes o elige otra.`;
  }
  for (const c of f.companions) if (!c.name.trim()) e[`comp_${c.id}`] = 'Escribe el nombre del acompañante.';
  return e;
}

/**
 * Reservation notes sent to the API: companions first, then what the person typed.
 * ponytail: companions live in `notes` because CreateReservationDto has no field for them;
 * move them to a real `companions` array once the backend accepts one.
 */
export function buildNotes(f: ReservationForm): string | undefined {
  const comps = f.companions.map((c) => {
    const doc = docKey(c.doc) ? ` (${docTypeOf(c.docType).v} ${docKey(c.doc)})` : '';
    return `${c.name.trim()}${doc}${c.minor ? ' · menor' : ''}`;
  });
  const parts = [comps.length ? `${COMPANIONS_PREFIX}${comps.join('; ')}` : '', f.notes.trim()].filter(Boolean);
  return parts.length ? parts.join('\n') : undefined;
}

const COMPANIONS_PREFIX = 'Acompañantes: ';
const MINOR_SUFFIX = ' · menor';

/** Reads back the companions `buildNotes` wrote, so check-in can register them as guests. */
export function parseCompanions(notes: string): Omit<Companion, 'id'>[] {
  const line = notes.split('\n').find((l) => l.startsWith(COMPANIONS_PREFIX));
  if (!line) return [];
  return line
    .slice(COMPANIONS_PREFIX.length)
    .split('; ')
    .filter((part) => part.trim())
    .map((part) => {
      const minor = part.endsWith(MINOR_SUFFIX);
      let rest = minor ? part.slice(0, -MINOR_SUFFIX.length) : part;
      let docType: DocType = minor ? 'TI' : 'CC';
      let doc = '';
      const open = rest.lastIndexOf(' (');
      if (rest.endsWith(')') && open > 0) {
        const [type, num] = rest.slice(open + 2, -1).split(' ');
        if (DOC_TYPES.some((d) => d.v === type) && num) {
          docType = type as DocType;
          doc = num;
          rest = rest.slice(0, open);
        }
      }
      return { name: rest.trim(), docType, doc, minor };
    });
}
