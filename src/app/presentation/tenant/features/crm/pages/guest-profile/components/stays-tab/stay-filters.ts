import { CrmGuestBooking } from '@/domain/tenant/crm/crm-guest.model';
import { dayOf } from '@/presentation/tenant/features/crm/guest-stays';

/** The Estadías filters; an empty string means "any". Dates are ISO days, YYYY-MM-DD. */
export interface StayFilters {
  place: string;
  status: string;
  channel: string;
  from: string;
  to: string;
}

export const NO_STAY_FILTERS: StayFilters = { place: '', status: '', channel: '', from: '', to: '' };

/** A booking's place key: its property, or its property name when the id is missing. */
export const placeKey = (b: CrmGuestBooking): string => b.propertyId || b.propertyName;

const isoDay = (iso: string): string => {
  const d = dayOf(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A stay is in the date range when any of its nights touches it, not only when it starts inside it. */
export function matchesStayFilters(b: CrmGuestBooking, f: StayFilters): boolean {
  if (f.place && placeKey(b) !== f.place) return false;
  if (f.status && b.status !== f.status) return false;
  if (f.channel && b.source !== f.channel) return false;
  if (f.to && isoDay(b.checkIn) > f.to) return false;
  if (f.from && isoDay(b.checkOut) < f.from) return false;
  return true;
}
