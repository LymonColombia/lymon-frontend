import { Observable } from 'rxjs';
import type { CheckInTraveler, Reservation } from '@/domain/shared/reservation/reservation.model';
import type { CreateReservationInput } from '@/domain/shared/reservation/use-cases/create-reservation.use-case';
import type { UpdateReservationInput } from '@/domain/shared/reservation/use-cases/update-reservation.use-case';

export interface PaginatedReservations {
  reservations: Reservation[];
  total: number;
}

export abstract class ReservationRepository {
  abstract getReservations(params?: { page?: number; limit?: number; status?: string; tenantId?: string }): Observable<PaginatedReservations>;
  abstract getReservationById(reservationId: string): Observable<Reservation>;
  abstract create(input: CreateReservationInput): Observable<Reservation>;
  abstract update(reservationId: string, input: UpdateReservationInput): Observable<Reservation>;
  abstract confirm(reservationId: string): Observable<void>;
  /** Travelers other than the payer become guests linked to the reservation as companions. */
  abstract checkIn(reservationId: string, travelers?: CheckInTraveler[]): Observable<void>;
  abstract checkOut(reservationId: string): Observable<void>;
  abstract cancel(reservationId: string): Observable<void>;
}
