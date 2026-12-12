import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { CrmRepositoryImpl } from './crm.repository.impl';
import { CrmGuestDto } from './crm.dto';
import { environment } from '@env';
import type { GuestCategory } from '@/domain/tenant/crm/crm-guest.model';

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

describe('CrmRepositoryImpl guest categories', () => {
  const CRM_URL = `${environment.apiUrl}/crm`;
  const GUEST_ID = 'g1';
  const VIP: GuestCategory = { id: 'c1', name: 'VIP', discountPercent: 15 };
  let repo: CrmRepositoryImpl;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), CrmRepositoryImpl] });
    repo = TestBed.inject(CrmRepositoryImpl);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('should GET the tenant categories and unwrap data when no guest is given', () => {
    let result: GuestCategory[] = [];
    repo.getGuestCategories().subscribe((r) => (result = r));

    const req = http.expectOne(`${CRM_URL}/guest-categories`);
    expect(req.request.method).toBe('GET');
    req.flush({ data: [VIP] });
    expect(result).toEqual([VIP]);
  });

  it('should GET the guest categories and unwrap data when a guest id is given', () => {
    let result: GuestCategory[] = [];
    repo.getGuestCategories(GUEST_ID).subscribe((r) => (result = r));

    const req = http.expectOne(`${CRM_URL}/guests/${GUEST_ID}/categories`);
    expect(req.request.method).toBe('GET');
    req.flush({ data: [VIP] });
    expect(result).toEqual([VIP]);
  });

  it('should POST a new category and unwrap data when no id is given', () => {
    let result: GuestCategory | undefined;
    repo.saveGuestCategory({ name: 'VIP', discountPercent: 15 }).subscribe((r) => (result = r));

    const req = http.expectOne(`${CRM_URL}/guest-categories`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ name: 'VIP', discountPercent: 15 });
    req.flush({ data: VIP });
    expect(result).toEqual(VIP);
  });

  it('should PATCH the category and unwrap data when an id is given', () => {
    let result: GuestCategory | undefined;
    repo.saveGuestCategory({ name: 'VIP', discountPercent: 20 }, VIP.id).subscribe((r) => (result = r));

    const req = http.expectOne(`${CRM_URL}/guest-categories/${VIP.id}`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ name: 'VIP', discountPercent: 20 });
    req.flush({ data: { ...VIP, discountPercent: 20 } });
    expect(result?.discountPercent).toBe(20);
  });

  it('should DELETE the category by id', () => {
    let done = false;
    repo.deleteGuestCategory(VIP.id).subscribe(() => (done = true));

    const req = http.expectOne(`${CRM_URL}/guest-categories/${VIP.id}`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
    expect(done).toBe(true);
  });

  it('should PUT the category ids for the guest and unwrap data', () => {
    let result: GuestCategory[] = [];
    repo.setGuestCategories(GUEST_ID, [VIP.id]).subscribe((r) => (result = r));

    const req = http.expectOne(`${CRM_URL}/guests/${GUEST_ID}/categories`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ categoryIds: [VIP.id] });
    req.flush({ data: [VIP] });
    expect(result).toEqual([VIP]);
  });
});
