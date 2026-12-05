import { Reservation } from '@/domain/shared/reservation/reservation.model';
import { dayNumber } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';

/** Stays that no longer hold a room: called off, or the guest already left. */
const RELEASED = new Set(['cancelled', 'canceled', 'cancelada', 'finished', 'checked-out', 'finalizada']);

const statusOf = (r: Reservation): string => String(r.status ?? '').trim().toLowerCase().replaceAll('_', '-');

/** How many stays hold each unit tonight: booked across `today`, not cancelled and not checked out. */
export function occupiedTonight(reservations: readonly Reservation[], today: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of reservations) {
    if (!r.unitId || RELEASED.has(statusOf(r))) continue;
    if (dayNumber(r.checkIn) <= today && today < dayNumber(r.checkOut)) {
      out.set(r.unitId, (out.get(r.unitId) ?? 0) + 1);
    }
  }
  return out;
}

/** Tonight in words for `total` identical rooms with `taken` of them booked. */
export function tonightLabel(taken: number, total: number): string {
  const busy = Math.min(taken, total);
  if (total <= 1) return busy ? 'Ocupada' : 'Libre';
  if (busy === 0) return `${total} libres`;
  if (busy === total) return `Las ${total} ocupadas`;
  return `${busy} de ${total} ocupadas`;
}
