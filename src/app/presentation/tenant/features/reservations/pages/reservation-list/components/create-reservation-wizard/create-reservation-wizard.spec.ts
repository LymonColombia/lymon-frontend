import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { CreateReservationWizardComponent } from './create-reservation-wizard';
import { CreateTenantGuestUseCase } from '@/domain/tenant/tenant-guest/use-cases/create-tenant-guest.use-case';
import { CreateReservationUseCase } from '@/domain/shared/reservation/use-cases/create-reservation.use-case';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { GetUnitsUseCase } from '@/domain/shared/property/use-cases/get-units.use-case';
import { FindTenantGuestByIdNumberUseCase } from '@/domain/tenant/tenant-guest/use-cases/find-tenant-guest-by-id-number.use-case';

const mockCreateTenantGuestUseCase = { execute: vi.fn() };
const mockCreateReservationUseCase = { execute: vi.fn() };
const mockGetPropertiesUseCase = { execute: vi.fn() };
const mockGetUnitsUseCase = { execute: vi.fn() };
const mockFindTenantGuestByIdNumberUseCase = { execute: vi.fn() };

// Far-future dates so the "check-in not before today" rule never trips.
const CHECK_IN = '2099-07-01';
const CHECK_OUT = '2099-07-05';
const DOC = '1.020.448.315';
const DOC_KEY = '1020448315';

const UNIT = { id: 'unit-1', name: 'Suite 1', maxGuests: 3, pricePerNight: 100000 };
const FOUND_GUEST = { id: 'guest-1', fullName: 'Ana Gómez', primaryEmail: 'ana@test.com' };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Internals = any;

async function setup() {
  const testingModule = TestBed.configureTestingModule({
    imports: [CreateReservationWizardComponent],
    providers: [
      { provide: CreateTenantGuestUseCase, useValue: mockCreateTenantGuestUseCase },
      { provide: CreateReservationUseCase, useValue: mockCreateReservationUseCase },
      { provide: GetPropertiesUseCase, useValue: mockGetPropertiesUseCase },
      { provide: GetUnitsUseCase, useValue: mockGetUnitsUseCase },
      { provide: FindTenantGuestByIdNumberUseCase, useValue: mockFindTenantGuestByIdNumberUseCase },
    ],
  });

  testingModule.overrideComponent(CreateReservationWizardComponent, {
    set: { imports: [], template: '' },
  });

  await testingModule.compileComponents();

  const fixture = TestBed.createComponent(CreateReservationWizardComponent);
  fixture.detectChanges();
  const c = fixture.componentInstance as Internals;

  return { fixture, component: fixture.componentInstance, c };
}

/** Walks an existing guest to the summary step, ready to submit. */
function goToSummaryAsFoundGuest(c: Internals): void {
  c.setDoc({ doc: DOC });
  c.next(); // lookup -> found -> step 1
  c.set('checkIn', CHECK_IN);
  c.set('checkOut', CHECK_OUT);
  c.next(); // step 1 -> 2
}

/** Fills a new guest on step 0 and goes on to the summary step. */
function goToSummaryAsNewGuest(c: Internals): void {
  c.setDoc({ doc: DOC });
  c.next(); // lookup -> unknown, stays on step 0
  c.set('guest', 'Luis Pérez');
  c.set('email', 'luis@test.com');
  c.set('phone', '3001234567');
  c.next(); // step 0 -> 1
  c.set('checkIn', CHECK_IN);
  c.set('checkOut', CHECK_OUT);
  c.next(); // step 1 -> 2
}

describe('CreateReservationWizardComponent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.resetTestingModule();

    mockGetPropertiesUseCase.execute.mockReturnValue(of([{ id: 'property-1', name: 'Casa Azul' }]));
    mockGetUnitsUseCase.execute.mockReturnValue(of([UNIT]));
    mockCreateReservationUseCase.execute.mockReturnValue(of({}));
    mockCreateTenantGuestUseCase.execute.mockReturnValue(
      of({ guestId: 'guest-new', fullName: 'Luis Pérez', primaryEmail: 'luis@test.com' }),
    );
    mockFindTenantGuestByIdNumberUseCase.execute.mockReturnValue(of(FOUND_GUEST));
  });

  describe('initialisation', () => {
    it('should preselect the only property and its only unit', async () => {
      const { c } = await setup();

      expect(mockGetUnitsUseCase.execute).toHaveBeenCalledWith('property-1');
      expect(c.form().propertyId).toBe('property-1');
      expect(c.form().unitId).toBe('unit-1');
      expect(c.step()).toBe(0);
    });

    it('should set saveError when properties fail to load', async () => {
      mockGetPropertiesUseCase.execute.mockReturnValue(throwError(() => new Error('boom')));
      const { c } = await setup();

      expect(c.saveError()).toContain('No pudimos cargar tus propiedades');
    });
  });

  describe('step 0 — guest lookup', () => {
    it('should look the document up (normalised) when pressing Continuar on step 0', async () => {
      const { c } = await setup();
      c.setDoc({ doc: DOC });

      c.next();

      expect(mockFindTenantGuestByIdNumberUseCase.execute).toHaveBeenCalledWith(DOC_KEY);
    });

    it('should jump to step 1 with the guest data when the guest is found', async () => {
      const { c } = await setup();
      c.setDoc({ doc: DOC });

      c.next();

      expect(c.step()).toBe(1);
      expect(c.form()).toEqual(
        expect.objectContaining({ looked: true, guestId: 'guest-1', guest: 'Ana Gómez', email: 'ana@test.com' }),
      );
      expect(c.found()).toBe(true);
      expect(c.looking()).toBe(false);
    });

    it('should stay on step 0 in new-guest mode when the document is unknown', async () => {
      mockFindTenantGuestByIdNumberUseCase.execute.mockReturnValue(of(null));
      const { c } = await setup();
      c.setDoc({ doc: DOC });

      c.next();

      expect(c.step()).toBe(0);
      expect(c.isNew()).toBe(true);
      expect(c.form().guestId).toBe('');
    });

    it('should not look up and should flag the document when it is empty', async () => {
      const { c } = await setup();

      c.next();

      expect(mockFindTenantGuestByIdNumberUseCase.execute).not.toHaveBeenCalled();
      expect(c.errors().doc).toBeTruthy();
      expect(c.step()).toBe(0);
    });

    it('should set lookupError and stop looking when the lookup fails', async () => {
      mockFindTenantGuestByIdNumberUseCase.execute.mockReturnValue(throwError(() => new Error('net')));
      const { c } = await setup();
      c.setDoc({ doc: DOC });

      c.next();

      expect(c.lookupError()).toContain('No pudimos buscar el documento');
      expect(c.looking()).toBe(false);
      expect(c.step()).toBe(0);
    });

    it('should forget the previous lookup when the document changes', async () => {
      const { c } = await setup();
      c.setDoc({ doc: DOC });
      c.next();

      c.setDoc({ doc: '99999' });

      expect(c.form()).toEqual(expect.objectContaining({ looked: false, guestId: '', guest: '', email: '' }));
    });
  });

  describe('validation blocks moving on', () => {
    it('should block a new guest without name and email on step 0', async () => {
      mockFindTenantGuestByIdNumberUseCase.execute.mockReturnValue(of(null));
      const { c } = await setup();
      c.setDoc({ doc: DOC });
      c.next(); // lookup

      c.next(); // try to continue with empty guest data

      expect(c.step()).toBe(0);
      expect(c.errors().guest).toBeTruthy();
      expect(c.errors().email).toBeTruthy();
    });

    it('should block step 1 without dates', async () => {
      const { c } = await setup();
      c.setDoc({ doc: DOC });
      c.next();

      c.next();

      expect(c.step()).toBe(1);
      expect(c.errors().date).toBeTruthy();
    });

    it('should block step 1 without a unit', async () => {
      mockGetUnitsUseCase.execute.mockReturnValue(of([UNIT, { ...UNIT, id: 'unit-2' }]));
      const { c } = await setup();
      c.setDoc({ doc: DOC });
      c.next();
      c.set('checkIn', CHECK_IN);
      c.set('checkOut', CHECK_OUT);

      c.next();

      expect(c.step()).toBe(1);
      expect(c.errors().unit).toBeTruthy();
    });

    it('should block step 1 when people exceed the unit maxGuests', async () => {
      const { c } = await setup();
      c.setDoc({ doc: DOC });
      c.next();
      c.set('checkIn', CHECK_IN);
      c.set('checkOut', CHECK_OUT);
      // maxGuests = 3, so 3 companions make 4 people
      c.addCompanion();
      c.addCompanion();
      c.addCompanion();
      c.form().companions.forEach((comp: { id: number }) => c.setCompanion(comp.id, { name: 'Acompañante Uno' }));

      c.next();

      expect(c.step()).toBe(1);
      expect(c.errors().pax).toBeTruthy();
    });

    it('should block step 1 when a companion has no name', async () => {
      const { c } = await setup();
      c.setDoc({ doc: DOC });
      c.next();
      c.set('checkIn', CHECK_IN);
      c.set('checkOut', CHECK_OUT);
      c.addCompanion();
      const id = c.form().companions[0].id;

      c.next();

      expect(c.step()).toBe(1);
      expect(c.compError(id)).toBeTruthy();
    });

    it('should move back one step but never below 0', async () => {
      const { c } = await setup();
      c.setDoc({ doc: DOC });
      c.next(); // step 1

      c.back();
      c.back();

      expect(c.step()).toBe(0);
    });
  });

  describe('companions and dates', () => {
    it('should add, edit and remove companions', async () => {
      const { c } = await setup();

      c.addCompanion();
      const id = c.form().companions[0].id;
      c.setCompanion(id, { name: 'Mia' });
      expect(c.form().companions[0].name).toBe('Mia');
      expect(c.pax()).toBe(2);

      c.removeCompanion(id);
      expect(c.form().companions).toEqual([]);
    });

    it('should switch a companion document to TI when marked as minor', async () => {
      const { c } = await setup();
      c.addCompanion();
      const id = c.form().companions[0].id;

      c.setCompanion(id, { minor: true });

      expect(c.form().companions[0].docType).toBe('TI');
    });

    it('should clear check-out when the new check-in is not before it', async () => {
      const { c } = await setup();
      c.set('checkOut', CHECK_OUT);

      c.pickCheckIn('2099-07-10');

      expect(c.form().checkIn).toBe('2099-07-10');
      expect(c.form().checkOut).toBe('');
    });
  });

  describe('submit', () => {
    it('should create only the reservation for an existing guest, with guestsCount = 1 + companions and notes', async () => {
      const { c } = await setup();
      c.setDoc({ doc: DOC });
      c.next();
      c.set('checkIn', CHECK_IN);
      c.set('checkOut', CHECK_OUT);
      c.addCompanion();
      c.setCompanion(c.form().companions[0].id, { name: 'Mia Gómez', doc: '123456', docType: 'TI' });
      c.next(); // to summary

      c.next(); // submit

      expect(mockCreateTenantGuestUseCase.execute).not.toHaveBeenCalled();
      expect(mockCreateReservationUseCase.execute).toHaveBeenCalledWith({
        propertyId: 'property-1',
        unitId: 'unit-1',
        guestId: 'guest-1',
        checkIn: CHECK_IN,
        checkOut: CHECK_OUT,
        guestsCount: 2,
        source: 'MANUAL',
        notes: 'Acompañantes: Mia Gómez (TI 123456)',
      });
    });

    it('should send notes as undefined when there are no companions', async () => {
      const { c } = await setup();
      goToSummaryAsFoundGuest(c);

      c.next();

      expect(mockCreateReservationUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({ guestsCount: 1, notes: undefined }),
      );
    });

    it('should not submit before reaching the summary step', async () => {
      const { c } = await setup();
      c.setDoc({ doc: DOC });
      c.next();

      expect(mockCreateReservationUseCase.execute).not.toHaveBeenCalled();
    });

    it('should create the guest (with documentType and phone) and then the reservation for a new guest', async () => {
      mockFindTenantGuestByIdNumberUseCase.execute.mockReturnValue(of(null));
      const { c } = await setup();
      goToSummaryAsNewGuest(c);

      c.next(); // submit

      expect(mockCreateTenantGuestUseCase.execute).toHaveBeenCalledWith({
        fullName: 'Luis Pérez',
        primaryEmail: 'luis@test.com',
        idNumber: DOC_KEY,
        documentType: 'CC',
        phone: '3001234567',
      });
      expect(mockCreateReservationUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({ guestId: 'guest-new', guestsCount: 1 }),
      );
    });

    it('should not create the guest twice when the reservation fails and is retried', async () => {
      mockFindTenantGuestByIdNumberUseCase.execute.mockReturnValue(of(null));
      mockCreateReservationUseCase.execute.mockReturnValueOnce(throwError(() => new Error('fail')));
      const { c } = await setup();
      goToSummaryAsNewGuest(c);

      c.next(); // first submit fails
      expect(c.saving()).toBe(false);
      expect(c.saveError()).not.toBe('');
      expect(c.form().guestId).toBe('guest-new');

      c.next(); // retry succeeds

      expect(mockCreateTenantGuestUseCase.execute).toHaveBeenCalledTimes(1);
      expect(mockCreateReservationUseCase.execute).toHaveBeenCalledTimes(2);
      expect(mockCreateReservationUseCase.execute).toHaveBeenLastCalledWith(
        expect.objectContaining({ guestId: 'guest-new' }),
      );
      expect(c.saveError()).toBe('');
    });

    it('should not create a reservation when guest creation fails', async () => {
      mockFindTenantGuestByIdNumberUseCase.execute.mockReturnValue(of(null));
      mockCreateTenantGuestUseCase.execute.mockReturnValue(
        throwError(() => ({ error: { message: ['Correo inválido', 'otro'] } })),
      );
      const { c } = await setup();
      goToSummaryAsNewGuest(c);

      c.next();

      expect(mockCreateReservationUseCase.execute).not.toHaveBeenCalled();
      expect(c.saveError()).toBe('Correo inválido');
      expect(c.saving()).toBe(false);
    });

    it('should emit reservationCreated on success', async () => {
      const { component, c } = await setup();
      const created = vi.fn();
      component.reservationCreated.subscribe(created);
      goToSummaryAsFoundGuest(c);

      c.next();

      expect(created).toHaveBeenCalledTimes(1);
      expect(c.saving()).toBe(false);
      expect(c.saveError()).toBe('');
    });

    it('should set saveError from the API message and not emit when the reservation fails', async () => {
      mockCreateReservationUseCase.execute.mockReturnValue(
        throwError(() => ({ error: { message: 'Unidad no disponible' } })),
      );
      const { component, c } = await setup();
      const created = vi.fn();
      component.reservationCreated.subscribe(created);
      goToSummaryAsFoundGuest(c);

      c.next();

      expect(c.saveError()).toBe('Unidad no disponible');
      expect(created).not.toHaveBeenCalled();
      expect(c.saving()).toBe(false);
    });

    it('should fall back to a generic saveError when the error has no message', async () => {
      mockCreateReservationUseCase.execute.mockReturnValue(throwError(() => new Error()));
      const { c } = await setup();
      goToSummaryAsFoundGuest(c);

      c.next();

      expect(c.saveError()).toContain('No pudimos crear la reserva');
    });
  });

  describe('closing', () => {
    it('should emit closeWizard when closed', async () => {
      const { component, c } = await setup();
      const closed = vi.fn();
      component.closeWizard.subscribe(closed);

      c.onClose();

      expect(closed).toHaveBeenCalledTimes(1);
    });
  });
});
