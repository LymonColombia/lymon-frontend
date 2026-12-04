import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Property, Unit } from '@/domain/shared/property/property.model';
import { Reservation } from '@/domain/shared/reservation/reservation.model';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { GetUnitsUseCase } from '@/domain/shared/property/use-cases/get-units.use-case';
import { GetReservationsUseCase } from '@/domain/shared/reservation/use-cases/get-reservations.use-case';
import { CheckInReservationUseCase } from '@/domain/shared/reservation/use-cases/check-in-reservation.use-case';
import { CheckOutReservationUseCase } from '@/domain/shared/reservation/use-cases/check-out-reservation.use-case';
import { GetTenantGuestsUseCase } from '@/domain/tenant/tenant-guest/use-cases/get-tenant-guests.use-case';
import { GetStaffUseCase } from '@/domain/tenant/staff/use-cases/get-staff.use-case';
import { GetShiftsUseCase } from '@/domain/tenant/shift/use-cases/get-shifts.use-case';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';
import { todayNumber } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';
import { isoOf } from '@/presentation/tenant/features/shifts/pages/shift-board/shift-board.utils';
import { DashboardComponent } from './dashboard';

const TODAY = todayNumber();

const properties: Property[] = [
  { id: 'p1', name: 'Casa Laureles', propertyType: 'HOTEL', city: 'Medellín' },
  { id: 'p2', name: 'Hostal Centro', propertyType: 'HOSTAL', city: 'Medellín' },
];
const units: Record<string, Unit[]> = {
  p1: [{ id: 'u1', name: 'Hab. 101' }, { id: 'u2', name: 'Hab. 102' }],
  p2: [{ id: 'u3', name: 'Cama 10' }],
};

function stay(id: string, unitId: string, propertyId: string, from: number, to: number, over: Partial<Reservation> = {}): Reservation {
  return {
    id,
    tenantId: 't1',
    propertyId,
    unitId,
    guestId: `g-${id}`,
    guestName: `Huésped ${id}`,
    checkIn: isoOf(TODAY + from),
    checkOut: isoOf(TODAY + to),
    nights: to - from,
    source: 'BOOKING',
    status: 'confirmed',
    guestsCount: 2,
    pricePerNight: 100,
    totalPrice: 200,
    createdAt: '',
    updatedAt: '',
    ...over,
  };
}

const reservations: Reservation[] = [
  stay('arr', 'u1', 'p1', 0, 2),
  stay('dep', 'u2', 'p1', -2, 0),
  stay('in', 'u3', 'p2', -1, 3, { status: 'active' }),
];

async function setup(opts: { role?: 'ADMIN' | 'STAFF'; list?: Reservation[]; props?: Property[]; unitsPending?: boolean } = {}) {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  const checkIn = vi.fn().mockReturnValue(of(undefined));

  await TestBed.configureTestingModule({
    imports: [DashboardComponent],
    providers: [
      provideRouter([]),
      { provide: GetPropertiesUseCase, useValue: { execute: vi.fn().mockReturnValue(of(opts.props ?? properties)) } },
      { provide: GetUnitsUseCase, useValue: { execute: (id: string) => (opts.unitsPending ? NEVER : of(units[id] ?? [])) } },
      {
        provide: GetReservationsUseCase,
        useValue: { execute: vi.fn().mockReturnValue(of({ reservations: opts.list ?? reservations, total: 3 })) },
      },
      { provide: CheckInReservationUseCase, useValue: { execute: checkIn } },
      { provide: CheckOutReservationUseCase, useValue: { execute: vi.fn().mockReturnValue(of(undefined)) } },
      { provide: GetTenantGuestsUseCase, useValue: { execute: () => of([]) } },
      {
        provide: GetStaffUseCase,
        useValue: { execute: () => of([{ id: 'u-owner', email: 'hector@ejemplo.co', fullName: 'Héctor Díaz' }]) },
      },
      { provide: GetShiftsUseCase, useValue: { execute: () => of([]) } },
    ],
  }).compileComponents();

  TestBed.inject(UserSessionService).setUser({
    userId: 'u-owner',
    email: 'hector@ejemplo.co',
    tenantId: 't1',
    role: opts.role ?? 'ADMIN',
  });

  const fixture = TestBed.createComponent(DashboardComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, checkIn };
}

const texts = (el: HTMLElement, sel: string) => [...el.querySelectorAll(sel)].map((n) => n.textContent?.trim());

afterEach(() => {
  vi.unstubAllGlobals();
  TestBed.resetTestingModule();
});

describe('DashboardComponent', () => {
  it('greets the person and names the scope', async () => {
    const { el } = await setup();
    expect(el.querySelector('.lead-in')?.textContent).toContain('Hola, Héctor. Todas las propiedades (2).');
  });

  it('keeps the skeleton until the units are in, instead of an empty day', async () => {
    const { el } = await setup({ unitsPending: true });
    expect(el.querySelectorAll('.skel').length).toBeGreaterThan(0);
    expect(el.querySelector('.soon')).toBeNull();
    expect(el.querySelector('.pz-v')).toBeNull();
  });

  it('fills the strip with tonight, arrivals, departures and guests in the house', async () => {
    const { el } = await setup();
    expect(texts(el, '.pz-v').slice(0, 4)).toEqual(['67 %', '1', '1', '4']);
    expect(texts(el, '.pz .k-label')[4]).toMatch(/^Reservado en /);
  });

  it('lists the day at the front desk and filters it with the tabs', async () => {
    const { fixture, el } = await setup();
    const groups = () => [...el.querySelectorAll('.mv-group')].map((g) => g.getAttribute('aria-labelledby'));
    expect(groups()).toEqual(['mv-dep', 'mv-arr']);
    expect(texts(el, '.mv-row .ch')).toEqual(['Booking.com', 'Booking.com']);

    (el.querySelectorAll('.mvtabs .chip')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(groups()).toEqual(['mv-arr']);
  });

  it('marks a check-in done once the server confirms it', async () => {
    const { fixture, el, checkIn } = await setup();
    const btn = [...el.querySelectorAll('.mv-act app-ui-button')].find((b) =>
      b.textContent?.includes('Hacer check-in'),
    ) as HTMLElement;
    btn.click();
    fixture.detectChanges();

    expect(checkIn).toHaveBeenCalledWith('arr');
    const folded = [...el.querySelectorAll('.linkbtn')].find((b) => b.textContent?.includes('Ver 1 registrada')) as HTMLButtonElement;
    folded.click();
    fixture.detectChanges();
    expect(texts(el, '.mv .st')).toContain('Check-in hecho');
  });

  it('shows each unit with its state, grouped by property', async () => {
    const { el } = await setup();
    expect(texts(el, '.ug-t')).toEqual(['Casa Laureles', 'Hostal Centro']);
    expect([...el.querySelectorAll('.tile')].map((t) => [...t.classList].find((c) => c !== 'tile'))).toEqual(['arr', 'dep', 'occ']);
  });

  it('follows the property chosen in the header', async () => {
    const { fixture, el } = await setup();
    TestBed.inject(PropertyScopeService).select('p2');
    fixture.detectChanges();

    expect(el.querySelector('.lead-in')?.textContent).toContain('Hostal Centro, Medellín');
    expect(el.querySelectorAll('.ug-t')).toHaveLength(0);
    expect(texts(el, '.hm-row .hm-l').slice(1)).toEqual(['Hostal Centro']);
  });

  it('hides money from staff', async () => {
    const { el } = await setup({ role: 'STAFF' });
    expect(texts(el, '.pz .k-label')[4]).toBe('Por preparar hoy');
    expect(texts(el, '.chrow.head .num')).toEqual(['Reservas']);
  });

  it('says there is no movement yet without bookings', async () => {
    const { el } = await setup({ list: [] });
    expect(el.querySelector('.soon')?.textContent).toContain('Todavía no hay movimiento');
    expect(el.querySelector('.pulse')).toBeNull();
  });

  it('asks a new account to create its first property', async () => {
    const { el } = await setup({ props: [], list: [] });
    expect(el.querySelector('.h1')?.textContent).toContain('Hola, Héctor');
    expect(el.querySelector('.setup-list li.now')?.textContent).toContain('Crea tu primera propiedad');
  });
});
