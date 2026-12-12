import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ReservationRepositoryImpl } from './reservation.repository.impl';
import type { CheckInTraveler } from '@/domain/shared/reservation/reservation.model';
import { environment } from '@env';

const RESERVATION_ID = 'res-1';
const CHECK_IN_URL = `${environment.apiUrl}${environment.reservations.endpoint}/${RESERVATION_ID}/check-in`;

const TRAVELERS: CheckInTraveler[] = [
  { fullName: 'Ana López', documentType: 'CC', documentNumber: '1020448315', nationality: 'CO' },
  { fullName: 'John Smith', documentType: 'PA', documentNumber: 'AB1234567', nationality: 'US' },
];

describe('ReservationRepositoryImpl', () => {
  let sut: ReservationRepositoryImpl;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    sut = TestBed.inject(ReservationRepositoryImpl);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('checkIn()', () => {
    it('should POST { travelers } when given a non-empty array', () => {
      sut.checkIn(RESERVATION_ID, TRAVELERS).subscribe();

      const req = http.expectOne(CHECK_IN_URL);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ travelers: TRAVELERS });
      req.flush(null);
    });

    it.each([
      { label: 'undefined', travelers: undefined },
      { label: 'an empty array', travelers: [] as CheckInTraveler[] },
    ])('should POST an empty body when travelers is $label', ({ travelers }) => {
      sut.checkIn(RESERVATION_ID, travelers).subscribe();

      const req = http.expectOne(CHECK_IN_URL);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({});
      req.flush(null);
    });

    it('should propagate HTTP errors', () => {
      const onError = vi.fn();
      sut.checkIn(RESERVATION_ID).subscribe({ error: onError });

      http.expectOne(CHECK_IN_URL).flush({ message: 'boom' }, { status: 400, statusText: 'Bad Request' });

      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError.mock.calls[0][0].status).toBe(400);
    });
  });
});
