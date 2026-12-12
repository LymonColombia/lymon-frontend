import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';

import { GuestCategoriesComponent } from './guest-categories';
import { GuestCategory } from '@/domain/tenant/crm/crm-guest.model';
import { GetGuestCategoriesUseCase } from '@/domain/tenant/crm/use-cases/get-guest-categories.use-case';
import { SaveGuestCategoryUseCase } from '@/domain/tenant/crm/use-cases/save-guest-category.use-case';
import { DeleteGuestCategoryUseCase } from '@/domain/tenant/crm/use-cases/delete-guest-category.use-case';
import { SetCrmGuestCategoriesUseCase } from '@/domain/tenant/crm/use-cases/set-crm-guest-categories.use-case';

const GUEST_ID = 'g1';
const VIP: GuestCategory = { id: 'c1', name: 'VIP', discountPercent: 15 };
const CORP: GuestCategory = { id: 'c2', name: 'Corporativo', discountPercent: 10 };

describe('GuestCategoriesComponent', () => {
  let fixture: ComponentFixture<GuestCategoriesComponent>;
  let component: GuestCategoriesComponent;
  let getMock: { execute: ReturnType<typeof vi.fn> };
  let saveMock: { execute: ReturnType<typeof vi.fn> };
  let deleteMock: { execute: ReturnType<typeof vi.fn> };
  let setMock: { execute: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    getMock = { execute: vi.fn((guestId?: string) => of(guestId ? [VIP] : [CORP, VIP])) };
    saveMock = { execute: vi.fn() };
    deleteMock = { execute: vi.fn().mockReturnValue(of(undefined)) };
    setMock = { execute: vi.fn().mockReturnValue(of([])) };

    await TestBed.configureTestingModule({
      imports: [GuestCategoriesComponent],
      providers: [
        { provide: GetGuestCategoriesUseCase, useValue: getMock },
        { provide: SaveGuestCategoryUseCase, useValue: saveMock },
        { provide: DeleteGuestCategoryUseCase, useValue: deleteMock },
        { provide: SetCrmGuestCategoriesUseCase, useValue: setMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(GuestCategoriesComponent);
    fixture.componentRef.setInput('guestId', GUEST_ID);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => vi.unstubAllGlobals());

  const submitForm = (name: string, percent: string) => {
    component.name.set(name);
    component.percent.set(percent);
    component.submit(new Event('submit'));
  };

  beforeEach(() => {
    component = fixture.componentInstance;
  });

  it('should load both lists and render only the assigned categories as chips', () => {
    expect(getMock.execute).toHaveBeenCalledWith();
    expect(getMock.execute).toHaveBeenCalledWith(GUEST_ID);
    expect(component.all().map((c) => c.id)).toEqual(['c2', 'c1']);
    const chips = Array.from(fixture.nativeElement.querySelectorAll('.pchip')).map((e) =>
      (e as HTMLElement).textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(chips).toHaveLength(1);
    expect(chips[0]).toContain('VIP · 15 %');
  });

  it('should assign optimistically and send the new id list when toggling an unassigned category', () => {
    component.toggle(CORP);

    expect(component.assignedIds()).toEqual(['c1', 'c2']);
    expect(setMock.execute).toHaveBeenCalledWith(GUEST_ID, ['c1', 'c2']);
  });

  it('should revert the assignment and show an error when the API fails on toggle', () => {
    setMock.execute.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    component.toggle(VIP);

    expect(component.assignedIds()).toEqual(['c1']);
    expect(component.error()).toBe('No se pudo actualizar la categoría del cliente.');
  });

  it('should save then assign the new category to the guest when creating', () => {
    const created: GuestCategory = { id: 'c3', name: 'Frecuente', discountPercent: 5 };
    saveMock.execute.mockReturnValue(of(created));

    submitForm('Frecuente', '5');

    expect(saveMock.execute).toHaveBeenCalledWith({ name: 'Frecuente', discountPercent: 5 }, undefined);
    expect(setMock.execute).toHaveBeenCalledWith(GUEST_ID, ['c1', 'c3']);
    expect(component.all().some((c) => c.id === 'c3')).toBe(true);
  });

  it('should pass the id and not reassign when editing an existing category', () => {
    saveMock.execute.mockReturnValue(of({ ...VIP, discountPercent: 20 }));
    component.edit(VIP);

    submitForm('VIP', '20');

    expect(saveMock.execute).toHaveBeenCalledWith({ name: 'VIP', discountPercent: 20 }, 'c1');
    expect(setMock.execute).not.toHaveBeenCalled();
  });

  it('should show the duplicate-name message when the API answers 409', () => {
    saveMock.execute.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

    submitForm('VIP', '10');

    expect(component.error()).toBe('Ya existe una categoría con ese nombre.');
    expect(component.isSaving()).toBe(false);
  });

  it.each([
    { name: 'VIP', percent: '0' },
    { name: 'VIP', percent: '101' },
    { name: 'VIP', percent: '10.5' },
    { name: 'VIP', percent: '' },
    { name: '   ', percent: '10' },
  ])('should block the API call and show validation when name "$name" and percent "$percent"', ({ name, percent }) => {
    submitForm(name, percent);

    expect(saveMock.execute).not.toHaveBeenCalled();
    expect(component.error()).toBe('Escribe un nombre y un descuento entero entre 1 y 100.');
  });

  it('should do nothing when the user cancels the confirmation on remove', () => {
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(false));

    component.remove(VIP);

    expect(deleteMock.execute).not.toHaveBeenCalled();
    expect(component.all()).toHaveLength(2);
  });

  it('should delete and drop the category from both lists when the user confirms', () => {
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true));

    component.remove(VIP);

    expect(deleteMock.execute).toHaveBeenCalledWith('c1');
    expect(component.all().map((c) => c.id)).toEqual(['c2']);
    expect(component.assignedIds()).toEqual([]);
  });
});
