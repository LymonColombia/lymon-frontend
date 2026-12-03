import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '@env';
import { ShiftRepositoryImpl } from './shift.repository.impl';

describe('ShiftRepositoryImpl', () => {
  let repo: ShiftRepositoryImpl;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    repo = TestBed.inject(ShiftRepositoryImpl);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('filters the list with the query keys the API accepts', () => {
    let items: unknown;
    repo.getShifts('p1', '2026-11-16', '2026-11-22').subscribe((res) => (items = res));

    const req = http.expectOne((r) => r.url === `${environment.apiUrl}${environment.shifts.endpoint}`);
    expect(req.request.params.get('propertyId')).toBe('p1');
    expect(req.request.params.get('dateFrom')).toBe('2026-11-16');
    expect(req.request.params.get('dateTo')).toBe('2026-11-22');
    expect(req.request.params.has('startDate')).toBe(false);
    expect(req.request.params.has('endDate')).toBe(false);

    req.flush({ data: { items: [] } });
    expect(items).toEqual([]);
  });

  it('sends no date filters when none are given', () => {
    repo.getShifts().subscribe();
    const req = http.expectOne(() => true);
    expect(req.request.params.keys()).toEqual([]);
    req.flush({ data: { items: [] } });
  });
});
