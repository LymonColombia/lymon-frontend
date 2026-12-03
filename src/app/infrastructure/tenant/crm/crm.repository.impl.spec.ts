import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { CrmRepositoryImpl } from './crm.repository.impl';
import { CrmGuestDto } from './crm.dto';

const guest = (n: number): CrmGuestDto => ({
  guestId: `g${n}`,
  fullName: `Guest ${n}`,
  primaryEmail: `g${n}@x.co`,
  phone: null,
  status: 'active',
  tags: [],
  lifecycleStatus: 'NO_RESERVATION',
});

const page = (items: CrmGuestDto[], n: number, totalPages: number) => ({
  data: { items, pagination: { total: totalPages * 100, page: n, limit: 100, totalPages } },
});

describe('CrmRepositoryImpl paging', () => {
  let repo: CrmRepositoryImpl;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), CrmRepositoryImpl] });
    repo = TestBed.inject(CrmRepositoryImpl);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads every page of guests, not only the first', () => {
    let names: string[] = [];
    repo.getGuests().subscribe((res) => (names = res.data.map((g) => g.name)));

    const first = http.expectOne((req) => req.url.endsWith('/guests') && req.params.get('page') === '1');
    expect(first.request.params.get('limit')).toBe('100');
    first.flush(page([guest(1)], 1, 3));

    http.expectOne((req) => req.params.get('page') === '2').flush(page([guest(2)], 2, 3));
    http.expectOne((req) => req.params.get('page') === '3').flush(page([guest(3)], 3, 3));

    expect(names).toEqual(['Guest 1', 'Guest 2', 'Guest 3']);
  });

  it('stops after one request when everything fits on the first page', () => {
    let count = 0;
    repo.getGuests().subscribe((res) => (count = res.data.length));
    http.expectOne((req) => req.params.get('page') === '1').flush(page([guest(1), guest(2)], 1, 1));
    expect(count).toBe(2);
  });
});
