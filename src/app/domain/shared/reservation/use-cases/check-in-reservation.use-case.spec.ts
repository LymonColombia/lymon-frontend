import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { CheckInReservationUseCase } from './check-in-reservation.use-case';
import { ReservationRepository } from '@/domain/shared/reservation/reservation.repository';
import type { CheckInTraveler } from '@/domain/shared/reservation/reservation.model';

const RESERVATION_ID = 'res-1';
const TRAVELERS: CheckInTraveler[] = [
  { fullName: 'Ana López', documentType: 'CC', documentNumber: '1020448315', nationality: 'CO' },
];

describe('CheckInReservationUseCase', () => {
  let sut: CheckInReservationUseCase;
  let repository: { checkIn: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    repository = { checkIn: vi.fn().mockReturnValue(of(undefined)) };
    TestBed.configureTestingModule({ providers: [{ provide: ReservationRepository, useValue: repository }] });
    sut = TestBed.inject(CheckInReservationUseCase);
  });

  it('should pass the travelers through to the repository', () => {
    sut.execute(RESERVATION_ID, TRAVELERS).subscribe();

    expect(repository.checkIn).toHaveBeenCalledWith(RESERVATION_ID, TRAVELERS);
  });

  it('should call the repository with undefined travelers when none are given', () => {
    sut.execute(RESERVATION_ID).subscribe();

    expect(repository.checkIn).toHaveBeenCalledWith(RESERVATION_ID, undefined);
  });

  it('should propagate repository errors', () => {
    const error = new Error('fail');
    repository.checkIn.mockReturnValue(throwError(() => error));
    const onError = vi.fn();

    sut.execute(RESERVATION_ID).subscribe({ error: onError });

    expect(onError).toHaveBeenCalledWith(error);
  });
});
