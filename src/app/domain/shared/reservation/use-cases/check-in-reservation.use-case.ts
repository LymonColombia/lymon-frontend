import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ReservationRepository } from '@/domain/shared/reservation/reservation.repository';
import type { CheckInTraveler } from '@/domain/shared/reservation/reservation.model';

@Injectable({ providedIn: 'root' })
export class CheckInReservationUseCase {
  private readonly repository = inject(ReservationRepository);

  execute(reservationId: string, travelers?: CheckInTraveler[]): Observable<void> {
    return this.repository.checkIn(reservationId, travelers);
  }
}
