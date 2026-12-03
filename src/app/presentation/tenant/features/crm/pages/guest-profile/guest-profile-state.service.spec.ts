import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';

import { CrmGuest, CrmGuestBooking, CrmGuestNote } from '@/domain/tenant/crm/crm-guest.model';
import { CreateCrmGuestNoteUseCase } from '@/domain/tenant/crm/use-cases/create-crm-guest-note.use-case';
import { DeleteCrmGuestNoteUseCase } from '@/domain/tenant/crm/use-cases/delete-crm-guest-note.use-case';
import { GetCrmGuestBookingsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guest-bookings.use-case';
import { GetCrmGuestEmailsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guest-emails.use-case';
import { GetCrmGuestNotesUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guest-notes.use-case';
import { GetCrmGuestRatingsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guest-ratings.use-case';
import { GetCrmGuestStatsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guest-stats.use-case';
import { GetCrmGuestsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guests.use-case';
import { PinCrmGuestNoteUseCase } from '@/domain/tenant/crm/use-cases/pin-crm-guest-note.use-case';
import { SendCrmGuestMessageUseCase } from '@/domain/tenant/crm/use-cases/send-crm-guest-message.use-case';
import { UpdateCrmGuestNoteUseCase } from '@/domain/tenant/crm/use-cases/update-crm-guest-note.use-case';
import { UpdateCrmGuestTagsUseCase } from '@/domain/tenant/crm/use-cases/update-crm-guest-tags.use-case';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { GetUnitsUseCase } from '@/domain/shared/property/use-cases/get-units.use-case';
import { GetStaffUseCase } from '@/domain/tenant/staff/use-cases/get-staff.use-case';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { GuestProfileStateService } from './guest-profile-state.service';

const GUEST: CrmGuest = { id: 'g1', name: 'Ana Betancur', email: 'ana@ejemplo.co', phone: '+573001112233', status: 'active', tags: ['vip'] };

const BOOKING: CrmGuestBooking = {
  id: 'b1',
  propertyId: 'p1',
  propertyName: '',
  unitId: 'u1',
  unitName: '',
  checkIn: '2026-10-01T00:00:00.000Z',
  checkOut: '2026-10-03T00:00:00.000Z',
  status: 'CHECKED_OUT',
  totalAmount: 400,
  source: 'BOOKING',
  createdAt: '2026-09-01T00:00:00.000Z',
};

const NOTE: CrmGuestNote = {
  id: 'n1',
  note: 'Prefiere piso alto',
  type: 'preference',
  status: 'not_pinned',
  createdAt: '2026-10-02T00:00:00.000Z',
  createdById: 'u-laura',
};

const RATINGS_PAGE = (page: number, totalPages: number) => ({
  items: [{ id: `r${page}`, unitId: 'u1', unitName: 'Hab. 204', rate: 5, message: '', createdAt: '2026-10-04T00:00:00.000Z' }],
  averageRating: 5,
  pagination: { total: totalPages, page, limit: 20, totalPages },
});

describe('GuestProfileStateService', () => {
  const mocks = {
    guests: { execute: vi.fn() },
    bookings: { execute: vi.fn() },
    notes: { execute: vi.fn() },
    emails: { execute: vi.fn() },
    ratings: { execute: vi.fn() },
    stats: { execute: vi.fn() },
    properties: { execute: vi.fn() },
    units: { execute: vi.fn() },
    createNote: { execute: vi.fn() },
    updateNote: { execute: vi.fn() },
    deleteNote: { execute: vi.fn() },
    pinNote: { execute: vi.fn() },
    send: { execute: vi.fn() },
    tags: { execute: vi.fn() },
    staff: { execute: vi.fn() },
  };
  let state: GuestProfileStateService;

  beforeEach(() => {
    Object.values(mocks).forEach((m) => m.execute.mockReset());
    mocks.guests.execute.mockReturnValue(of([GUEST]));
    mocks.bookings.execute.mockReturnValue(of([BOOKING]));
    mocks.notes.execute.mockReturnValue(of([NOTE]));
    mocks.emails.execute.mockReturnValue(of([]));
    mocks.ratings.execute.mockImplementation((_: string, p: { page: number }) => of(RATINGS_PAGE(p.page, 2)));
    mocks.stats.execute.mockReturnValue(of({ monthlySpending: [], bookingOrigins: { total: 0, sources: [] } }));
    mocks.properties.execute.mockReturnValue(of([{ id: 'p1', name: 'Casa Laureles', propertyType: 'HOTEL', city: 'Medellín' }]));
    mocks.units.execute.mockReturnValue(of([{ id: 'u1', name: 'Hab. 204' }]));
    mocks.staff.execute.mockReturnValue(of([{ id: 'u-laura', email: 'l@x.co', isOwner: false, emailVerified: true, fullName: 'Laura Gómez' }]));

    TestBed.configureTestingModule({
      providers: [
        GuestProfileStateService,
        { provide: GetCrmGuestsUseCase, useValue: mocks.guests },
        { provide: GetCrmGuestBookingsUseCase, useValue: mocks.bookings },
        { provide: GetCrmGuestNotesUseCase, useValue: mocks.notes },
        { provide: GetCrmGuestEmailsUseCase, useValue: mocks.emails },
        { provide: GetCrmGuestRatingsUseCase, useValue: mocks.ratings },
        { provide: GetCrmGuestStatsUseCase, useValue: mocks.stats },
        { provide: GetPropertiesUseCase, useValue: mocks.properties },
        { provide: GetUnitsUseCase, useValue: mocks.units },
        { provide: CreateCrmGuestNoteUseCase, useValue: mocks.createNote },
        { provide: UpdateCrmGuestNoteUseCase, useValue: mocks.updateNote },
        { provide: DeleteCrmGuestNoteUseCase, useValue: mocks.deleteNote },
        { provide: PinCrmGuestNoteUseCase, useValue: mocks.pinNote },
        { provide: SendCrmGuestMessageUseCase, useValue: mocks.send },
        { provide: UpdateCrmGuestTagsUseCase, useValue: mocks.tags },
        { provide: GetStaffUseCase, useValue: mocks.staff },
        { provide: UserSessionService, useValue: { currentUser: () => ({ userId: 'u-me' }) } },
      ],
    });
    state = TestBed.inject(GuestProfileStateService);
  });

  it('loads the guest and everything about them', () => {
    state.load('g1');
    expect(state.guest()?.name).toBe('Ana Betancur');
    expect(state.isGuestLoading()).toBe(false);
    expect(state.notes()).toEqual([NOTE]);
    expect(state.ratings()).toHaveLength(1);
    expect(state.isStatsLoading()).toBe(false);
  });

  it('uses the guest the list handed over instead of fetching every guest', () => {
    state.load('g1', GUEST);
    expect(mocks.guests.execute).not.toHaveBeenCalled();
    expect(state.guest()).toBe(GUEST);
    expect(mocks.bookings.execute).toHaveBeenCalledWith('g1');
  });

  it('says who wrote each note: you, a staff name, or nobody when unknown', () => {
    state.load('g1');
    expect(state.authorOf(NOTE)).toBe('Laura Gómez');
    expect(state.authorOf({ ...NOTE, createdById: 'u-me' })).toBe('ti');
    expect(state.authorOf({ ...NOTE, createdById: 'u-gone' })).toBeNull();
  });

  it('still loads the profile when the staff list fails', () => {
    mocks.staff.execute.mockReturnValue(throwError(() => new Error('no')));
    state.load('g1');
    expect(state.guest()?.id).toBe('g1');
    expect(state.authorOf(NOTE)).toBeNull();
  });

  it('fills missing property and unit names from the catalogue', () => {
    state.load('g1');
    expect(state.bookings()[0].propertyName).toBe('Casa Laureles');
    expect(state.bookings()[0].unitName).toBe('Hab. 204');
    expect(state.isBookingsLoading()).toBe(false);
  });

  it('flags a guest that is not in the list', () => {
    state.load('missing');
    expect(state.notFound()).toBe(true);
    expect(mocks.bookings.execute).not.toHaveBeenCalled();
  });

  it('explains an expired session', () => {
    mocks.guests.execute.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    state.load('g1');
    expect(state.guestError()).toBe('Tu sesión expiró. Inicia sesión nuevamente.');
  });

  it('adds a tag at once and puts the old ones back when the API refuses', () => {
    state.load('g1');
    mocks.tags.execute.mockReturnValue(throwError(() => new Error('no')));
    state.toggleTag('family');
    expect(mocks.tags.execute).toHaveBeenCalledWith('g1', ['vip', 'family']);
    expect(state.tags()).toEqual(['vip']);
  });

  it('keeps a removed tag removed when the API accepts', () => {
    state.load('g1');
    mocks.tags.execute.mockReturnValue(of(undefined));
    state.toggleTag('vip');
    expect(state.tags()).toEqual([]);
  });

  it('pins at once and unpins again when the API refuses', () => {
    state.load('g1');
    mocks.pinNote.execute.mockReturnValue(throwError(() => new Error('no')));
    state.togglePin(NOTE);
    expect(mocks.pinNote.execute).toHaveBeenCalledWith('g1', 'n1');
    expect(state.notes()[0].status).toBe('not_pinned');
  });

  it('reloads the notes after creating one', () => {
    state.load('g1');
    mocks.createNote.execute.mockReturnValue(of(undefined));
    mocks.notes.execute.mockClear();
    state.createNote({ note: 'Llega tarde', type: 'general', status: 'not_pinned' }).subscribe();
    expect(mocks.createNote.execute).toHaveBeenCalledWith('g1', { note: 'Llega tarde', type: 'general', status: 'not_pinned' });
    expect(mocks.notes.execute).toHaveBeenCalledWith('g1');
  });

  it('appends the next page of reviews until there are no more', () => {
    state.load('g1');
    expect(state.hasMoreRatings()).toBe(true);
    state.loadMoreRatings();
    expect(state.ratings().map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(state.hasMoreRatings()).toBe(false);
  });
});
