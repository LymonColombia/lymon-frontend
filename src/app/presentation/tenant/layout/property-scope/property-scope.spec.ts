import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';

import { PropertyScopeComponent } from './property-scope';

const PROPERTIES = [
  { id: 'p1', name: 'Casa Laureles', propertyType: 'CASA', city: 'Medellín' },
  { id: 'p2', name: 'Loft Poblado', propertyType: 'APARTAMENTO', city: 'Medellín' },
];

describe('PropertyScopeComponent', () => {
  let fixture: ComponentFixture<PropertyScopeComponent>;
  let el: HTMLElement;
  const role = signal('ADMIN');
  const store = new Map<string, string>();

  async function setup(properties = PROPERTIES) {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: GetPropertiesUseCase, useValue: { execute: () => of(properties) } },
        { provide: UserSessionService, useValue: { currentUser: () => ({ role: role() }) } },
      ],
    });
    fixture = TestBed.createComponent(PropertyScopeComponent);
    el = fixture.nativeElement;
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const trigger = () => el.querySelector<HTMLButtonElement>('.scope-btn')!;
  const items = () => Array.from(el.querySelectorAll<HTMLElement>('[role="menuitem"]'));

  async function openMenu() {
    trigger().click();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => role.set('ADMIN'));
  afterEach(() => vi.unstubAllGlobals());

  it('starts on all properties and shows how many there are', async () => {
    await setup();
    expect(trigger().textContent).toContain('Todas las propiedades');
    expect(el.querySelector('.scope-n')?.textContent?.trim()).toBe('2');
  });

  it('lists every property with its city, plus a way to add one', async () => {
    await setup();
    await openMenu();
    const text = items().map((i) => i.textContent?.replace(/\s+/g, ' ').trim());
    expect(text[0]).toContain('Todas las propiedades');
    expect(text[1]).toContain('Casa Laureles Medellín');
    expect(text[2]).toContain('Loft Poblado');
    expect(text[3]).toContain('Nueva propiedad');
  });

  it('picks a property, marks it, and remembers it', async () => {
    await setup();
    await openMenu();
    items()[1].click();
    fixture.detectChanges();

    expect(trigger().textContent).toContain('Casa Laureles');
    expect(el.querySelector('.scope-n')).toBeNull();
    expect(store.get('lyhost-property-scope')).toBe('p1');

    await openMenu();
    expect(items()[1].querySelector('.tick')).not.toBeNull();
    expect(items()[0].querySelector('.tick')).toBeNull();
  });

  it('goes back to all properties', async () => {
    await setup();
    await openMenu();
    items()[2].click();
    fixture.detectChanges();
    await openMenu();
    items()[0].click();
    fixture.detectChanges();
    expect(trigger().textContent).toContain('Todas las propiedades');
  });

  it('opens the properties page from "Nueva propiedad"', async () => {
    await setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await openMenu();
    items()[3].click();
    expect(navigate).toHaveBeenCalledWith(['/admin/properties']);
  });

  it('does not offer to add a property to staff', async () => {
    role.set('STAFF');
    await setup();
    await openMenu();
    expect(items().some((i) => i.textContent?.includes('Nueva propiedad'))).toBe(false);
  });

  it('says so when there are no properties', async () => {
    await setup([]);
    expect(trigger().textContent).toContain('Sin propiedades');
    expect(trigger().classList.contains('scope-btn--static')).toBe(true);
  });
});
