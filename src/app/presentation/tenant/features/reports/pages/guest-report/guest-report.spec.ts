import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PlanType } from '@/domain/tenant/auth/auth.model';
import { Property } from '@/domain/shared/property/property.model';
import { Reservation } from '@/domain/shared/reservation/reservation.model';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { GetReservationsUseCase } from '@/domain/shared/reservation/use-cases/get-reservations.use-case';
import { GetCrmGuestsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guests.use-case';
import { GetTenantGuestsUseCase } from '@/domain/tenant/tenant-guest/use-cases/get-tenant-guests.use-case';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';
import { todayNumber } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';
import { isoOf } from '@/presentation/tenant/features/shifts/pages/shift-board/shift-board.utils';
import { GuestReportComponent } from './guest-report';

const TODAY = todayNumber();

const properties: Property[] = [
  { id: 'p1', name: 'Casa Laureles', propertyType: 'HOTEL', city: 'Medellín' },
  { id: 'p2', name: 'Hostal Centro', propertyType: 'HOSTAL', city: 'Medellín' },
];

function stay(id: string, guestId: string, propertyId: string, from: number, to: number, over: Partial<Reservation> = {}): Reservation {
  return {
    id,
    tenantId: 't1',
    propertyId,
    unitId: 'u1',
    guestId,
    checkIn: isoOf(TODAY + from),
    checkOut: isoOf(TODAY + to),
    nights: to - from,
    source: 'DIRECT',
    status: 'finished',
    guestsCount: 2,
    pricePerNight: 100,
    totalPrice: 1_000_000,
    createdAt: `${isoOf(TODAY + from - 10)}T12:00:00Z`,
    updatedAt: '',
    ...over,
  };
}

const reservations: Reservation[] = [
  stay('a1', 'g1', 'p1', -60, -57, { totalPrice: 2_000_000 }),
  stay('a2', 'g1', 'p1', -20, -18, { source: 'BOOKING', createdAt: `${isoOf(TODAY - 50)}T12:00:00Z` }),
  stay('b1', 'g2', 'p2', -10, -7, { totalPrice: 4_000_000, source: 'AIRBNB' }),
  stay('c1', 'g3', 'p2', -400, -398),
  stay('d1', 'g4', 'p1', 5, 7),
];

async function setup(opts: { role?: 'ADMIN' | 'STAFF'; plan?: PlanType; list?: Reservation[]; query?: Record<string, string> } = {}) {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  const getReservations = vi.fn().mockReturnValue(of({ reservations: opts.list ?? reservations, total: 5 }));

  await TestBed.configureTestingModule({
    imports: [GuestReportComponent],
    providers: [
      provideRouter([]),
      ...(opts.query ? [{ provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(opts.query) } } }] : []),
      { provide: GetPropertiesUseCase, useValue: { execute: vi.fn().mockReturnValue(of(properties)) } },
      { provide: GetReservationsUseCase, useValue: { execute: getReservations } },
      {
        provide: GetTenantGuestsUseCase,
        useValue: {
          execute: () =>
            of([
              { id: 'g1', fullName: 'Ana Betancur' },
              { id: 'g2', fullName: 'Santiago Arango' },
            ]),
        },
      },
      {
        provide: GetCrmGuestsUseCase,
        useValue: {
          execute: () =>
            of([
              { id: 'g1', name: 'Ana Betancur', email: '', phone: '', status: 'active', tags: ['VIP', 'Familia'] },
              { id: 'g2', name: 'Santiago Arango', email: '', phone: '', status: 'active', tags: ['Familia'] },
            ]),
        },
      },
    ],
  }).compileComponents();

  TestBed.inject(UserSessionService).setUser({
    userId: 'u-owner',
    email: 'hector@ejemplo.co',
    tenantId: 't1',
    role: opts.role ?? 'ADMIN',
    planType: opts.plan ?? 'PLUS',
  });

  const fixture = TestBed.createComponent(GuestReportComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, getReservations };
}

const texts = (el: HTMLElement, sel: string) => [...el.querySelectorAll(sel)].map((n) => n.textContent?.trim());

afterEach(() => {
  vi.unstubAllGlobals();
  TestBed.resetTestingModule();
});

describe('GuestReportComponent', () => {
  it('opens with the figures of the last twelve months, then who came back', async () => {
    const { el } = await setup();
    expect(el.querySelector('.lead-in')?.textContent).toContain('Todas las propiedades (2), últimos 12 meses');
    expect(texts(el, '.kpis .k-label')).toEqual(['Huéspedes', 'Vuelven', 'Gasto por huésped', 'Anticipación media']);
    expect(texts(el, '.kpis .kpi-v')).toEqual(['2', '50 %', '$ 3.500.000', '17 días']);
    expect(el.querySelector('.ring-n')?.textContent).toBe('2');
    expect(texts(el, '.key-n')).toEqual(['1', '1', '0', '0']);
  });

  it('ranks the best guests by spend and by stays', async () => {
    const { fixture, el } = await setup();
    expect(el.querySelector('.card-t')?.textContent).toContain('Mejores huéspedes por gasto');
    expect(el.querySelector('.ranking .card-d')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Los 2 que más gastaron');
    expect(el.querySelector('.ranking .card-d .fig')?.textContent).toBe('2');
    // the figures in a support line stand apart from their words
    expect(texts(el, '.kpis .kpi-s .fig').slice(0, 3)).toEqual(['3', '1,5', '1']);
    expect(texts(el, '.tbl.top .namebtn')).toEqual(['Santiago Arango', 'Ana Betancur']);

    (el.querySelectorAll('.chips .chip')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.card-t')?.textContent).toContain('Huéspedes que más vuelven');
    expect(texts(el, '.tbl.top .namebtn')).toEqual(['Ana Betancur', 'Santiago Arango']);
  });

  it('keeps the order in the URL, and reads it back', async () => {
    const { fixture, el } = await setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    (el.querySelectorAll('.chips .chip')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { orden: 'estadias' }, replaceUrl: true }));

    TestBed.resetTestingModule();
    const again = await setup({ query: { orden: 'estadias' } });
    expect(again.el.querySelector('.card-t')?.textContent).toContain('Huéspedes que más vuelven');
  });

  it('opens the guest profile from the ranking', async () => {
    const { el } = await setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    (el.querySelector('.tbl.top .namebtn') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenCalledWith(['/admin/crm/guests', 'g2']);
  });

  it('splits bookings by channel, property and lead time', async () => {
    const { el } = await setup();
    expect(texts(el, '.chan .ch')).toEqual(['LyHost directa', 'Airbnb', 'Booking.com']);
    expect(texts(el, '.chan .lead')).toEqual(['10 días', '10 días', '30 días']);
    expect(texts(el, '.prop-n')).toEqual(['Casa Laureles', 'Hostal Centro']);
    expect(texts(el, '.pchip')).toEqual(['Familia', 'VIP']);
  });

  it('follows the property chosen in the header', async () => {
    const { fixture, el } = await setup();
    TestBed.inject(PropertyScopeService).select('p2');
    fixture.detectChanges();

    expect(el.querySelector('.lead-in')?.textContent).toContain('Hostal Centro, Medellín');
    expect(texts(el, '.tbl.top .namebtn')).toEqual(['Santiago Arango']);
    expect(el.querySelector('.props')).toBeNull();
  });

  it('hides money from staff', async () => {
    const { el } = await setup({ role: 'STAFF' });
    expect(texts(el, '.kpis .k-label')).not.toContain('Gasto por huésped');
    expect(el.querySelector('.chips')).toBeNull();
    expect(texts(el, '.tbl.top th')).not.toContain('Gastado');
    expect(el.querySelector('.card-t')?.textContent).toContain('Huéspedes que más vuelven');
  });

  it('says there are no stays yet, and that bookings count from the arrival', async () => {
    const { el } = await setup({ list: [] });
    expect(el.querySelector('.soon-t')?.textContent).toBe('Todavía no hay estadías');
    expect(el.querySelector('.soon')?.textContent).toContain('Las reservas cuentan desde el día de llegada.');
  });

  it('asks LyHost One accounts to move to Plus', async () => {
    const { el, getReservations } = await setup({ plan: 'LYMON_ONE' });
    expect(el.querySelector('.soon-t')?.textContent).toBe('Los reportes están desde LyHost Plus');
    // no scope line over a report that shows nothing
    expect(el.querySelector('.lead-in')).toBeNull();
    expect(getReservations).not.toHaveBeenCalled();
  });
});
