import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';

import { CrmGuest } from '@/domain/tenant/crm/crm-guest.model';
import { GuestProfileStateService } from './guest-profile-state.service';
import { GuestProfileComponent } from './guest-profile';

/** The page only reads the state; its loading is covered by the state's own spec. */
function fakeState(guest: CrmGuest | null) {
  return {
    guest: signal(guest),
    isGuestLoading: signal(false),
    guestError: signal<string | null>(null),
    notFound: signal(false),
    bookings: signal([]),
    notes: signal([]),
    emails: signal([]),
    status: signal({ key: 'none', label: 'Sin estadías', tone: 'off' }),
    load: vi.fn(),
  };
}

describe('GuestProfileComponent', () => {
  function create(guestId: string | null, guest: CrmGuest | null = null, query: Record<string, string> = {}) {
    const state = fakeState(guest);
    TestBed.configureTestingModule({
      imports: [GuestProfileComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap(guestId ? { guestId } : {}), queryParamMap: convertToParamMap(query) },
          },
        },
      ],
    });
    // the page provides its own state; swap it for the fake and keep the template out of the way
    TestBed.overrideComponent(GuestProfileComponent, {
      set: { providers: [{ provide: GuestProfileStateService, useValue: state }], template: '' },
    });
    const component = TestBed.createComponent(GuestProfileComponent).componentInstance;
    component.ngOnInit();
    return { component, state };
  }

  it('loads the guest from the route', () => {
    const { state } = create('g1');
    expect(state.load).toHaveBeenCalledWith('g1', null);
  });

  it('shows not found without a guest id', () => {
    const { state } = create(null);
    expect(state.load).not.toHaveBeenCalled();
    expect(state.notFound()).toBe(true);
  });

  it('opens the tab named in the URL and ignores unknown ones', () => {
    expect(create('g1', null, { tab: 'stats' }).component.tab()).toBe('stats');
    TestBed.resetTestingModule();
    expect(create('g1', null, { tab: 'nope' }).component.tab()).toBe('summary');
  });

  it('reads the activity filter from the URL', () => {
    const { component } = create('g1', null, { tab: 'activity', tipo: 'correos' });
    expect(component.tab()).toBe('activity');
    expect(component.activityFilter()).toBe('correos');
  });

  it('sends old notes and messages links to the activity timeline, filtered to their kind', () => {
    const notes = create('g1', null, { tab: 'notes' }).component;
    expect(notes.tab()).toBe('activity');
    expect(notes.activityFilter()).toBe('notas');
    TestBed.resetTestingModule();
    expect(create('g1', null, { tab: 'messages' }).component.activityFilter()).toBe('correos');
  });

  it('opens the activity tab with the note composer from "Nueva nota", and writes it to the URL', () => {
    const { component } = create('g1');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.compose('note');
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { tab: 'activity', tipo: null }, replaceUrl: true }),
    );
    expect(component.tab()).toBe('activity');
    expect(component.composer()).toBe('note');
    component.selectTab('stays');
    expect(component.composer()).toBeNull();
  });

  it('keeps the activity filter in the URL only while the activity tab is open', () => {
    const { component } = create('g1');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.filterActivity('reservas');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { tab: 'activity', tipo: 'reservas' } }));
    component.selectTab('summary');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { tab: null, tipo: null } }));
  });

  it('links WhatsApp to the phone digits, and hides it without a phone', () => {
    const guest: CrmGuest = { id: 'g1', name: 'Ana', email: 'a@b.co', phone: '+57 300 111 2233', status: 'active' };
    expect(create('g1', guest).component.whatsappUrl()).toBe('https://wa.me/573001112233');
    TestBed.resetTestingModule();
    expect(create('g1', { ...guest, phone: '' }).component.whatsappUrl()).toBeNull();
  });
});
