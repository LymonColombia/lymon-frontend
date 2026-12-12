import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { TenantReservations, ReservationViewModel } from './reservation-list';
import { ReservationRepository } from '@/domain/shared/reservation/reservation.repository';
import { StaffRepository } from '@/domain/tenant/staff/staff.repository';
import { TenantGuestRepository } from '@/domain/tenant/tenant-guest/tenant-guest.repository';
import { money } from './components/create-reservation-wizard/create-reservation-wizard.utils';
import type { Reservation } from '@/domain/shared/reservation/reservation.model';

describe('TenantReservations', () => {
  let component: TenantReservations;
  let fixture: ComponentFixture<TenantReservations>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TenantReservations],
      providers: [
        {
          provide: ReservationRepository,
          useValue: {
            getReservations: () => of({ reservations: [], total: 0 }),
            getReservationById: () => of(),
            create: () => of(),
            update: () => of(),
            confirm: () => of(undefined),
            checkIn: () => of(undefined),
            checkOut: () => of(undefined),
            cancel: () => of(undefined)
          }
        },
        {
          provide: StaffRepository,
          useValue: {
            getProperties: () => of({ data: [] }),
            getUnits: () => of({ data: { units: [], pagination: { total: 0, page: 1, limit: 10, totalPages: 1 } } }),
            getPublicUnits: () => of({ data: { units: [], pagination: { total: 0, page: 1, limit: 10, totalPages: 1 } } }),
            getStaff: () => of([]),
            getRoles: () => of({ roles: [] }),
            addStaff: () => of(),
            getPublicUnit: () => of({ data: { unit: { id: '1', name: 'Unit' } } }),
            deleteStaff: () => of()
          }
        },
        {
          provide: TenantGuestRepository,
          useValue: {
            createGuest: () => of({ guestId: '1', fullName: 'Guest', primaryEmail: 'guest@test.com' }),
            getGuests: () => of([]),
            findByIdNumber: () => of(null)
          }
        }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(TenantReservations);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('filters', () => {
    const baseReservation: ReservationViewModel = {
      id: 'r1',
      reservationNumber: 1001,
      guestName: 'Ana López',
      guestEmail: 'ana@mail.com',
      guestPhone: '',
      propertyName: 'Hotel Central',
      unitName: 'Suite 101',
      checkIn: '2026-07-01',
      checkOut: '2026-07-05',
      status: 'Confirmada',
      totalAmount: 500,
      createdAt: '',
      guestsCount: 1,
      notes: ''
    };

    beforeEach(() => {
      component.reservations.set([
        { ...baseReservation, id: 'r1', reservationNumber: 1001, guestName: 'Ana López', guestEmail: 'ana@mail.com', unitName: 'Suite 101', status: 'Confirmada' },
        { ...baseReservation, id: 'r2', reservationNumber: 1002, guestName: 'Luis Pérez', guestEmail: 'luis@mail.com', unitName: 'Habitación 201', status: 'Pendiente' },
        { ...baseReservation, id: 'r3', reservationNumber: 1003, guestName: 'Carla Ruiz', guestEmail: 'carla@mail.com', unitName: 'Habitación 203', status: 'Cancelada' },
        { ...baseReservation, id: 'r4', reservationNumber: 1004, guestName: 'Ana Torres', guestEmail: 'ana.torres@mail.com', propertyName: 'Vista Mar', unitName: 'Habitación 202', status: 'Check-in' },
        { ...baseReservation, id: 'r5', reservationNumber: 1005, guestName: 'Pedro Gómez', guestEmail: 'pedro@mail.com', unitName: 'Habitación 204', status: 'Finalizada' }
      ]);
    });

    it('default active filter shows pending, confirmed and check-in only', () => {
      component.statusFilter.set('active');
      const result = component.filteredReservations();
      expect(result).toHaveLength(3);
      expect(result.some((r) => r.status === 'Cancelada')).toBe(false);
      expect(result.some((r) => r.status === 'Finalizada')).toBe(false);
    });

    it.each([
      { filter: 'pending', status: 'Pendiente' },
      { filter: 'confirmed', status: 'Confirmada' },
      { filter: 'checked-in', status: 'Check-in' },
      { filter: 'finished', status: 'Finalizada' },
      { filter: 'cancelled', status: 'Cancelada' },
    ] as const)('shows only $status reservations when $filter filter is active', ({ filter, status }) => {
      component.statusFilter.set(filter);
      const result = component.filteredReservations();
      expect(result).toHaveLength(1);
      expect(result[0].status).toBe(status);
    });

    it('shows all reservations when all filter is active', () => {
      component.statusFilter.set('all');
      expect(component.filteredReservations()).toHaveLength(5);
    });

    it('searches across guest name, email, reservation id and property by default', () => {
      component.searchTerm.set('Ana');
      const result = component.filteredReservations();
      expect(result).toHaveLength(2);
      expect(result.every((r) =>
        r.guestName.toLowerCase().includes('ana') ||
        r.guestEmail.toLowerCase().includes('ana')
      )).toBe(true);
    });

    it('finds reservation by email', () => {
      component.searchTerm.set('luis@mail.com');
      const result = component.filteredReservations();
      expect(result).toHaveLength(1);
      expect(result[0].guestEmail).toBe('luis@mail.com');
    });

    it('finds reservation by reservation number', () => {
      component.searchTerm.set('1004');
      const result = component.filteredReservations();
      expect(result).toHaveLength(1);
      expect(result[0].reservationNumber).toBe(1004);
    });

    it('finds reservation by property or unit name', () => {
      component.searchTerm.set('vista mar');
      const result = component.filteredReservations();
      expect(result).toHaveLength(1);
      expect(result[0].propertyName).toBe('Vista Mar');
    });

    it('finds reservation by unit name across all fields', () => {
      component.searchTerm.set('Suite 101');
      const result = component.filteredReservations();
      expect(result).toHaveLength(1);
      expect(result[0].unitName).toBe('Suite 101');
    });

    it('paginates filtered reservations', () => {
      const manyPending = Array.from({ length: 25 }, (_, i) => ({
        ...baseReservation,
        id: `p${i}`,
        reservationNumber: 2000 + i,
        guestName: `Guest ${i}`,
        guestEmail: `guest${i}@mail.com`,
        status: 'Pendiente'
      }));
      const confirmed = { ...baseReservation, id: 'c1', reservationNumber: 3001, status: 'Confirmada' };
      component.reservations.set([...manyPending, confirmed]);
      component.statusFilter.set('pending');
      component.filteredCurrentPage.set(1);

      expect(component.filteredTotalPages()).toBe(3);
      expect(component.pagedReservations()).toHaveLength(10);
      expect(component.pagedReservations()[0].reservationNumber).toBe(2000);

      component.nextPage();
      expect(component.filteredCurrentPage()).toBe(2);
      expect(component.pagedReservations()[0].reservationNumber).toBe(2010);

      component.statusFilter.set('confirmed');
      component.filteredCurrentPage.set(1);
      expect(component.filteredTotalPages()).toBe(1);
      expect(component.pagedReservations()).toHaveLength(1);
    });
  });

  describe('detail drawer', () => {
    const TOTAL_AMOUNT = 450000;
    const baseVm: ReservationViewModel = {
      id: 'r1',
      reservationNumber: 12,
      guestName: 'Ana López',
      guestEmail: 'ana@mail.com',
      guestPhone: '3001234567',
      propertyName: 'Hotel Central',
      unitName: 'Suite 101',
      checkIn: '2026-07-01',
      checkOut: '2026-07-04',
      status: 'Confirmada',
      totalAmount: TOTAL_AMOUNT,
      createdAt: '',
      source: 'MANUAL',
      guestsCount: 2,
      notes: ''
    };
    const select = (overrides: Partial<ReservationViewModel> = {}) =>
      component.selectedReservation.set({ ...baseVm, ...overrides });
    const row = (key: string) => component.detail()?.rows.find((r) => r.k === key);

    it('should return null when there is no selected reservation', () => {
      component.selectedReservation.set(null);
      expect(component.detail()).toBeNull();
    });

    it('should build title and sub with padded code when reservation has a number', () => {
      select();
      expect(component.detail()?.title).toBe('Reserva de Ana López');
      expect(component.detail()?.sub).toBe('RSV-00012 · Suite 101, Hotel Central');
    });

    it('should omit the code part of sub when reservationNumber is 0', () => {
      select({ reservationNumber: 0 });
      expect(component.detail()?.sub).toBe('Suite 101, Hotel Central');
    });

    it.each([
      { status: 'Pendiente', cls: 'st wait' },
      { status: 'Confirmada', cls: 'st ok' },
      { status: 'Check-in', cls: 'st info' },
      { status: 'Cancelada', cls: 'st bad' },
      { status: 'Finalizada', cls: 'st ' },
    ])('should map status $status to class "$cls"', ({ status, cls }) => {
      select({ status });
      expect(component.detail()?.statusCls).toBe(cls);
    });

    it('should use plural nights when stay is longer than one night', () => {
      select({ checkIn: '2026-07-01', checkOut: '2026-07-04' });
      expect(component.detail()?.nights).toBe('3 noches');
    });

    it('should use singular night when stay is one night', () => {
      select({ checkIn: '2026-07-01', checkOut: '2026-07-02' });
      expect(component.detail()?.nights).toBe('1 noche');
    });

    it('should leave nights empty when dates are invalid', () => {
      select({ checkIn: '', checkOut: '' });
      expect(component.detail()?.nights).toBe('');
    });

    it('should include unit, guests, contact, channel and total rows', () => {
      select();
      expect(row('Unidad')?.v).toBe('Suite 101 · Hotel Central');
      expect(row('Huéspedes')?.v).toBe('2 huéspedes');
      expect(row('Contacto')?.v).toBe('3001234567 · ana@mail.com');
      expect(row('Canal')?.v).toBe('LyHost · reserva directa');
      expect(row('Total')?.v).toBe(money(TOTAL_AMOUNT));
    });

    it('should append the discount text to the total when discountPercent is above 0', () => {
      select({ discountPercent: 15 });
      expect(row('Total')?.v).toBe(`${money(TOTAL_AMOUNT)} · incluye 15 % de descuento`);
    });

    it('should show the plain total when discountPercent is 0 or missing', () => {
      select({ discountPercent: 0 });
      expect(row('Total')?.v).toBe(money(TOTAL_AMOUNT));
      select({ discountPercent: undefined });
      expect(row('Total')?.v).toBe(money(TOTAL_AMOUNT));
    });

    it('should use singular guest label when guestsCount is 1', () => {
      select({ guestsCount: 1 });
      expect(row('Huéspedes')?.v).toBe('1 huésped');
    });

    it('should show only the available contact detail', () => {
      select({ guestPhone: '' });
      expect(row('Contacto')?.v).toBe('ana@mail.com');
      select({ guestEmail: '' });
      expect(row('Contacto')?.v).toBe('3001234567');
    });

    it('should show a dash when there is no contact info', () => {
      select({ guestPhone: '', guestEmail: '' });
      expect(row('Contacto')?.v).toBe('—');
    });

    it('should label Booking reservations as Booking.com', () => {
      select({ source: 'BOOKING' });
      expect(row('Canal')?.v).toBe('Booking.com');
    });

    it('should add a Notas row only when notes are present', () => {
      select({ notes: '' });
      expect(row('Notas')).toBeUndefined();
      select({ notes: 'Llega tarde' });
      expect(row('Notas')?.v).toBe('Llega tarde');
    });

    it('should describe direct reservations as managed from LyHost', () => {
      select({ source: 'MANUAL' });
      expect(component.detail()?.note).toBe(
        'Reserva directa: la gestionas por completo desde LyHost, incluidos los cambios de fechas.'
      );
    });

    it('should point channel reservations to their channel for changes', () => {
      select({ source: 'BOOKING' });
      expect(component.detail()?.note).toBe(
        'Llegó por Booking.com. Los cambios de fechas o cancelaciones se hacen en Booking.com.'
      );
    });
  });

  describe('mapToViewModel', () => {
    const baseDomain = {
      id: 'r1',
      tenantId: 't1',
      propertyId: 'p1',
      unitId: 'u1',
      guestId: 'g1',
      checkIn: '2026-07-01T00:00:00.000Z',
      checkOut: '2026-07-04T00:00:00.000Z',
      nights: 3,
      source: 'MANUAL',
      status: 'confirmed',
      guestsCount: 3,
      pricePerNight: 100,
      totalPrice: 300,
      notes: 'Cuna extra',
      createdAt: '',
      updatedAt: ''
    } as Reservation;
    const map = (res: Reservation) =>
      (component as unknown as { mapToViewModel(r: Reservation): ReservationViewModel }).mapToViewModel(res);

    it('should map guestsCount, notes and guest phone from the maps', () => {
      component.guestPhonesMap.set({ g1: '3001234567' });
      const vm = map(baseDomain);
      expect(vm.guestsCount).toBe(3);
      expect(vm.notes).toBe('Cuna extra');
      expect(vm.guestPhone).toBe('3001234567');
    });

    it('should default guestsCount to 1, notes to empty and phone to empty when missing', () => {
      const vm = map({ ...baseDomain, guestsCount: undefined as unknown as number, notes: undefined });
      expect(vm.guestsCount).toBe(1);
      expect(vm.notes).toBe('');
      expect(vm.guestPhone).toBe('');
    });
  });

  describe('openEditModal', () => {
    it('should pre-fill the edit form notes with the reservation notes', () => {
      component.selectedReservation.set({
        id: 'r1', reservationNumber: 1, guestName: 'Ana', guestEmail: '', guestPhone: '',
        propertyName: 'P', unitName: 'U', checkIn: '2026-07-01', checkOut: '2026-07-04',
        status: 'Confirmada', totalAmount: 0, createdAt: '', guestsCount: 1, notes: 'Piso alto'
      });
      component.openEditModal();
      expect(component.editForm.notes).toBe('Piso alto');
      expect(component.editForm.checkIn).toBe('2026-07-01');
      expect(component.showEditModal()).toBe(true);
    });
  });

  describe('check-in with travelers', () => {
    const reservation = (patch: Partial<ReservationViewModel> = {}): ReservationViewModel => ({
      id: 'r1', reservationNumber: 1, guestName: 'Ana', guestEmail: '', guestPhone: '',
      propertyName: 'P', unitName: 'U', checkIn: '2020-01-01', checkOut: '2020-01-03',
      status: 'Confirmada', totalAmount: 0, createdAt: '', guestsCount: 1, notes: '', ...patch,
    });
    const travelers = [{ fullName: 'Ana', documentType: 'CC', documentNumber: '1020448315', nationality: 'CO' }];
    let checkIn: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      checkIn = vi.fn().mockReturnValue(of(undefined));
      (component as unknown as { checkInReservationUseCase: { execute: unknown } }).checkInReservationUseCase = { execute: checkIn };
    });

    it('should open the travelers dialog instead of checking in when guestsCount > 1 and date reached', () => {
      const res = reservation({ guestsCount: 2 });
      component.selectedReservation.set(res);

      component.onCheckInButtonClicked(res);

      expect(component.showCheckInTravelers()).toBe(true);
      expect(checkIn).not.toHaveBeenCalled();
    });

    it('should check in directly with no travelers when guestsCount is 1', () => {
      const res = reservation({ guestsCount: 1 });
      component.selectedReservation.set(res);

      component.onCheckInButtonClicked(res);

      expect(checkIn).toHaveBeenCalledWith('r1', undefined);
      expect(component.showCheckInTravelers()).toBe(false);
    });

    it('should show the info modal and not the travelers dialog when the date is not reached', () => {
      const res = reservation({ guestsCount: 3, checkIn: '2999-01-01' });
      component.selectedReservation.set(res);

      component.onCheckInButtonClicked(res);

      expect(component.showCheckInInfoModal()).toBe(true);
      expect(component.showCheckInTravelers()).toBe(false);
      expect(checkIn).not.toHaveBeenCalled();
    });

    it('should pass travelers to the use case and close the dialog on success', () => {
      component.selectedReservation.set(reservation({ guestsCount: 2 }));
      component.showCheckInTravelers.set(true);

      component.checkInReservation(travelers);

      expect(checkIn).toHaveBeenCalledWith('r1', travelers);
      expect(component.showCheckInTravelers()).toBe(false);
    });

    it('should close the travelers dialog when closeDetails() is called', () => {
      component.showCheckInTravelers.set(true);

      component.closeDetails();

      expect(component.showCheckInTravelers()).toBe(false);
    });
  });

  describe('removed keyboard handlers', () => {
    it('should no longer expose onEscapeKey or onCheckInAttempt', () => {
      expect((component as unknown as Record<string, unknown>)['onEscapeKey']).toBeUndefined();
      expect((component as unknown as Record<string, unknown>)['onCheckInAttempt']).toBeUndefined();
    });
  });
});
