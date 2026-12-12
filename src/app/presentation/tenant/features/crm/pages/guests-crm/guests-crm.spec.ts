import { TestBed } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { CrmGuest, CrmGuestBooking } from '@/domain/tenant/crm/crm-guest.model';
import { GetCrmGuestBookingsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guest-bookings.use-case';
import { GetCrmGuestsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guests.use-case';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';
import { GuestsCrmComponent } from './guests-crm';

const isoDay = (offset: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T00:00:00.000Z`;
};

const stay = (id: string, from: number, to: number, extra: Partial<CrmGuestBooking> = {}): CrmGuestBooking => ({
  id,
  propertyId: 'p1',
  propertyName: 'Casa Laureles',
  unitId: 'u1',
  unitName: 'Hab. 204',
  checkIn: isoDay(from),
  checkOut: isoDay(to),
  status: 'CONFIRMED',
  totalAmount: 200,
  source: 'DIRECT',
  createdAt: isoDay(from - 10),
  ...extra,
});

const GUESTS: CrmGuest[] = [
  { id: 'g1', name: 'Ana Betancur', email: 'ana@ejemplo.co', phone: '+573001112233', status: 'active', tags: ['vip'] },
  { id: 'g2', name: 'Carlos Restrepo', email: 'carlos@ejemplo.co', phone: '+573004445566', status: 'active', tags: ['business'] },
  { id: 'g3', name: 'Bruno Díaz', email: 'bruno@ejemplo.co', phone: '+573007778899', status: 'active' },
  { id: 'g4', name: 'Dora Sin Estadías', email: 'dora@ejemplo.co', phone: '', status: 'active', tags: ['vip', 'family', 'regular'] },
];

const BOOKINGS: Record<string, CrmGuestBooking[]> = {
  g1: [stay('a1', -2, 3)], // in house
  g2: [stay('c1', -40, -37), stay('c2', -10, -8)], // past, two stays
  g3: [stay('b1', 5, 7)], // arriving in five days
  g4: [],
};

/** The topbar's property scope, without loading properties. */
function fakeScope() {
  const chosen = signal<string | null>(null);
  const properties = [{ id: 'p1', name: 'Casa Laureles', propertyType: 'HOTEL', city: 'Medellín' }];
  return {
    selected: computed(() => properties.find((p) => p.id === chosen()) ?? null),
    select: (id: string | null) => chosen.set(id),
  };
}

describe('GuestsCrmComponent', () => {
  const getGuests = { execute: vi.fn() };
  const getBookings = { execute: vi.fn() };
  let scope: ReturnType<typeof fakeScope>;

  function create() {
    const fixture = TestBed.createComponent(GuestsCrmComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    getGuests.execute.mockReset().mockReturnValue(of(GUESTS));
    getBookings.execute.mockReset().mockImplementation((id: string) => of(BOOKINGS[id] ?? []));
    scope = fakeScope();
    TestBed.configureTestingModule({
      imports: [GuestsCrmComponent],
      providers: [
        provideRouter([]),
        { provide: GetCrmGuestsUseCase, useValue: getGuests },
        { provide: GetCrmGuestBookingsUseCase, useValue: getBookings },
        { provide: PropertyScopeService, useValue: scope },
      ],
    });
  });

  it('loads every guest with their bookings and derives where they are', () => {
    const c = create();
    expect(getBookings.execute).toHaveBeenCalledTimes(4);
    expect(c.isLoading()).toBe(false);
    const byId = Object.fromEntries(c.rows().map((r) => [r.id, r]));
    expect(byId['g1'].status.label).toBe('Hospedado');
    expect(byId['g2'].status.key).toBe('past');
    expect(byId['g2'].stays).toBe(2);
    expect(byId['g3'].status.label).toBe('Por llegar');
    expect(byId['g4'].status.key).toBe('none');
  });

  it('counts guests per status chip', () => {
    const c = create();
    expect(c.statusChips().map((chip) => chip.count)).toEqual([4, 1, 1, 1]);
  });

  it('sorts by stay proximity by default: in house, arriving, then past', () => {
    const c = create();
    expect(c.filteredRows().map((r) => r.id)).toEqual(['g1', 'g3', 'g2', 'g4']);
  });

  it('filters by status, by any active tag and by name, email or phone', () => {
    const c = create();
    c.setStatus('soon');
    expect(c.filteredRows().map((r) => r.id)).toEqual(['g3']);

    c.setStatus('all');
    c.toggleTag('vip');
    c.toggleTag('business');
    expect(c.filteredRows().map((r) => r.id).sort()).toEqual(['g1', 'g2', 'g4']);

    c.clearFilters();
    c.onQuery('7778');
    expect(c.filteredRows().map((r) => r.id)).toEqual(['g3']);
    c.onQuery('CARLOS@');
    expect(c.filteredRows().map((r) => r.id)).toEqual(['g2']);
  });

  it('toggles the sort direction on the same column and starts stays from the most', () => {
    const c = create();
    c.sortBy('name');
    expect(c.filteredRows()[0].name).toBe('Ana Betancur');
    expect(c.ariaSort('name')).toBe('ascending');
    c.sortBy('name');
    expect(c.filteredRows()[0].name).toBe('Dora Sin Estadías');
    c.sortBy('stays');
    expect(c.filteredRows()[0].id).toBe('g2');
    expect(c.ariaSort('stays')).toBe('descending');
  });

  it('pages twelve guests at a time', () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ ...GUESTS[2], id: `m${i}`, name: `Huésped ${i}` }));
    getGuests.execute.mockReturnValue(of(many));
    const c = create();
    expect(c.pageRows()).toHaveLength(12);
    expect(c.pageLine()).toBe('1–12 de 13');
    c.nextPage();
    expect(c.pageRows()).toHaveLength(1);
    expect(c.pageLine()).toBe('13–13 de 13');
  });

  it('keeps a guest whose bookings fail, without stays', () => {
    getBookings.execute.mockImplementation((id: string) =>
      id === 'g1' ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(BOOKINGS[id] ?? []),
    );
    const c = create();
    expect(c.rows().find((r) => r.id === 'g1')?.status.key).toBe('none');
  });

  it('explains a forbidden list', () => {
    getGuests.execute.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    const c = create();
    expect(c.errorMessage()).toBe('No tienes permisos para ver los huéspedes.');
    expect(c.isLoading()).toBe(false);
  });

  it('links each row to the profile, handing over the guest and the current filters', () => {
    const c = create();
    c.setStatus('in');
    const row = c.rows()[0];
    expect(c.profileLink(row)).toEqual(['/admin/crm/guests', 'g1']);
    expect(c.navState(row)).toEqual({ guest: GUESTS[0], listQuery: expect.objectContaining({ estado: 'in' }) });
  });

  it('restores filters, sort and page from the URL and ignores unknown values', async () => {
    await TestBed.inject(Router).navigateByUrl('/?estado=soon&etiquetas=vip,nope&orden=name-desc&pagina=1&q=ana');
    const c = create();
    expect(c.statusFilter()).toBe('soon');
    expect([...c.activeTags()]).toEqual(['vip']);
    expect(c.sortKey()).toBe('name');
    expect(c.sortDir()).toBe(-1);
    expect(c.query()).toBe('ana');
    expect(c.page()).toBe(0);
  });

  it('describes the default list with no params at all', () => {
    const c = create();
    expect(Object.values(c.queryParams()).every((v) => v === null)).toBe(true);
    c.sortBy('stays');
    expect(c.queryParams()['orden']).toBe('stays-desc');
  });

  it('shows the guests before their bookings arrive and fills each row in as they do', () => {
    const pending = new Subject<CrmGuestBooking[]>();
    getBookings.execute.mockImplementation((id: string) => (id === 'g1' ? pending : of(BOOKINGS[id] ?? [])));
    const c = create();
    const ana = () => c.rows().find((r) => r.id === 'g1');
    expect(c.isLoading()).toBe(false);
    expect(ana()?.loaded).toBe(false);
    pending.next(BOOKINGS['g1']);
    pending.complete();
    expect(ana()?.loaded).toBe(true);
    expect(ana()?.status.label).toBe('Hospedado');
  });

  it('keeps only guests who booked the property chosen in the topbar, and says so', () => {
    BOOKINGS['g2'] = [stay('c1', -40, -37, { propertyId: 'p2', propertyName: 'Hostal Centro' })];
    const c = create();
    scope.select('p1');
    expect(c.filteredRows().map((r) => r.id).sort()).toEqual(['g1', 'g3']);
    expect(c.scopeLine()).toBe('Mostrando: Casa Laureles');
    expect(c.hasFilters()).toBe(true);
    c.clearFilters();
    expect(scope.selected()).toBeNull();
    expect(c.scopeLine()).toBe('Mostrando: todas las propiedades');
    BOOKINGS['g2'] = [stay('c1', -40, -37), stay('c2', -10, -8)];
  });

  it('takes the bookings the list sends along and asks for none per guest', () => {
    getGuests.execute.mockReturnValue(of(GUESTS.map((g) => ({ ...g, bookings: BOOKINGS[g.id!] ?? [] }))));
    const c = create();
    expect(getBookings.execute).not.toHaveBeenCalled();
    expect(c.rows().find((r) => r.id === 'g1')?.status.label).toBe('Hospedado');
  });

  it('asks the API for the guests of the chosen property and reloads when it changes', () => {
    create();
    expect(getGuests.execute).toHaveBeenLastCalledWith({ propertyId: undefined });
    scope.select('p1');
    TestBed.tick();
    expect(getGuests.execute).toHaveBeenLastCalledWith({ propertyId: 'p1' });
    expect(getGuests.execute).toHaveBeenCalledTimes(2);
  });

  it('retries a failed load', () => {
    getGuests.execute.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    const c = create();
    expect(c.errorMessage()).not.toBeNull();
    c.retry();
    expect(c.errorMessage()).toBeNull();
    expect(c.rows()).toHaveLength(4);
  });
});
