import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AddStaffUseCase } from '@/domain/tenant/staff/use-cases/add-staff.use-case';
import { StaffManagementComponent } from './staff-management';
import { Property } from '@/domain/shared/property/property.model';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { Role, StaffMember } from '@/domain/tenant/staff/staff.model';
import { DeleteStaffUseCase } from '@/domain/tenant/staff/use-cases/delete-staff.use-case';
import { GetRolesUseCase } from '@/domain/tenant/staff/use-cases/get-roles.use-case';
import { GetStaffUseCase } from '@/domain/tenant/staff/use-cases/get-staff.use-case';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';
import { ToastService } from '@/presentation/tenant/services/toast.service';

const roles: Role[] = [{ id: 'r1', name: 'Recepción', permissions: [] }];
const properties: Property[] = [
  { id: 'p1', name: 'Casa Laureles', propertyType: 'HOTEL', city: 'Medellín' },
  { id: 'p2', name: 'Hostal Centro', propertyType: 'HOSTAL', city: 'Medellín' },
];
const staff: StaffMember[] = [
  { id: 'u-owner', email: 'hector@ejemplo.co', fullName: 'Héctor Díaz', isOwner: true, emailVerified: true },
  {
    id: 'u-laura',
    email: 'laura@ejemplo.co',
    fullName: 'Laura Gómez',
    isOwner: false,
    emailVerified: true,
    roleAssignments: [{ roleId: 'r1', scope: { type: 'PROPERTY', resourceIds: ['p1'] } }],
  },
  {
    id: 'u-luis',
    email: 'luis@ejemplo.co',
    fullName: 'Luis Ortega',
    isOwner: false,
    emailVerified: false,
    roleAssignments: [{ roleId: 'r1', scope: { type: 'PROPERTY', resourceIds: ['p2'] } }],
  },
];

async function setup(opts: { role?: 'ADMIN' | 'STAFF'; staffList?: StaffMember[]; del?: unknown } = {}) {
  const deleteExecute = vi.fn().mockReturnValue(opts.del ?? of({}));
  const getStaff = vi.fn().mockReturnValue(of(opts.staffList ?? staff));
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

  await TestBed.configureTestingModule({
    imports: [StaffManagementComponent],
    providers: [
      provideRouter([]),
      { provide: GetStaffUseCase, useValue: { execute: getStaff } },
      { provide: GetRolesUseCase, useValue: { execute: vi.fn().mockReturnValue(of(roles)) } },
      { provide: AddStaffUseCase, useValue: { execute: vi.fn() } },
      { provide: DeleteStaffUseCase, useValue: { execute: deleteExecute } },
      { provide: GetPropertiesUseCase, useValue: { execute: vi.fn().mockReturnValue(of(properties)) } },
    ],
  }).compileComponents();

  TestBed.inject(UserSessionService).setUser({
    userId: 'u-owner',
    email: 'hector@ejemplo.co',
    tenantId: 't1',
    role: opts.role ?? 'ADMIN',
  });

  const fixture = TestBed.createComponent(StaffManagementComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, deleteExecute, getStaff };
}

const names = (el: HTMLElement) =>
  [...el.querySelectorAll('.arr-who')].map((n) => n.textContent?.trim());

afterEach(() => {
  vi.unstubAllGlobals();
  TestBed.resetTestingModule();
});

describe('StaffManagementComponent', () => {
  it('opens the side form from the add button', async () => {
    const { fixture, el } = await setup();
    const cmp = fixture.componentInstance as unknown as { addOpen: () => boolean };
    expect(cmp.addOpen()).toBe(false);

    const add = [...el.querySelectorAll('app-ui-button')].find((b) =>
      b.textContent?.includes('Agregar persona'),
    ) as HTMLElement;
    add.click();

    expect(cmp.addOpen()).toBe(true);
  });

  it('lists everybody while all properties are chosen', async () => {
    const { el } = await setup();
    expect(names(el)).toEqual(['Héctor Díaz', 'Laura Gómez', 'Luis Ortega']);
    expect(el.querySelector('.sub')?.textContent).toContain('3 personas');
  });

  it('follows the property chosen in the header', async () => {
    const { fixture, el } = await setup();

    TestBed.inject(PropertyScopeService).select('p1');
    fixture.detectChanges();

    // The owner always shows; Luis works in the other property.
    expect(names(el)).toEqual(['Héctor Díaz', 'Laura Gómez']);
    expect(el.querySelector('.sub')?.textContent).toContain('2 personas · Casa Laureles');
  });

  it('shows the property chips, "Todas" for the owner, and the pending invitation', async () => {
    const { el } = await setup();
    const rows = [...el.querySelectorAll('tbody tr')];

    expect(rows[0].querySelector('.pchip')?.textContent?.trim()).toBe('Todas');
    expect(rows[1].querySelector('.pchip')?.textContent?.trim()).toBe('Casa Laureles');
    expect(rows[2].querySelector('.st')?.textContent?.trim()).toBe('Invitación enviada');
  });

  it('cannot delete the owner or yourself, but can delete others', async () => {
    const { el } = await setup();
    const rows = [...el.querySelectorAll('tbody tr')];
    const hasDelete = (r: Element) =>
      [...r.querySelectorAll('app-ui-button')].some((b) => b.textContent?.includes('Eliminar'));

    expect(hasDelete(rows[0])).toBe(false);
    expect(rows[0].textContent).toContain('Eres tú');
    expect(hasDelete(rows[1])).toBe(true);
  });

  it('hides add and delete from staff members', async () => {
    const { el } = await setup({ role: 'STAFF' });
    expect(el.querySelector('.pagehead')?.textContent).not.toContain('Agregar persona');
    expect(el.querySelector('tbody')?.textContent).not.toContain('Eliminar');
  });

  it('deletes after confirming and reloads the list', async () => {
    const { fixture, deleteExecute, getStaff } = await setup();
    const toast = vi.spyOn(TestBed.inject(ToastService), 'success');
    const cmp = fixture.componentInstance as unknown as {
      rows: () => { id: string; name: string }[];
      askDelete: (r: unknown) => void;
      confirmDelete: () => void;
    };

    cmp.askDelete(cmp.rows()[1]);
    cmp.confirmDelete();

    expect(deleteExecute).toHaveBeenCalledWith('u-laura');
    expect(toast).toHaveBeenCalled();
    expect(getStaff).toHaveBeenCalledTimes(2);
  });

  it('keeps the list and reports an error when deleting fails', async () => {
    const { fixture, deleteExecute } = await setup({ del: throwError(() => new Error('x')) });
    const error = vi.spyOn(TestBed.inject(ToastService), 'error');
    const cmp = fixture.componentInstance as unknown as {
      rows: () => unknown[];
      askDelete: (r: unknown) => void;
      confirmDelete: () => void;
    };

    cmp.askDelete(cmp.rows()[1]);
    cmp.confirmDelete();

    expect(deleteExecute).toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
    expect(cmp.rows()).toHaveLength(3);
  });

  it('shows an empty message when nobody works in the property', async () => {
    const { fixture, el } = await setup({ staffList: [staff[1]] });

    TestBed.inject(PropertyScopeService).select('p2');
    fixture.detectChanges();

    expect(el.textContent).toContain('No hay personas en esta propiedad');
  });
});
