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
import { LymonAccountService } from '@/infrastructure/tenant/services/lymon-account.service';
import { TokenService } from '@/infrastructure/tenant/services/token.service';
import { SetStaffRoleUseCase } from '@/domain/tenant/staff/use-cases/set-staff-role.use-case';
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

async function setup(
  opts: {
    role?: 'ADMIN' | 'STAFF';
    canManageTeam?: boolean;
    staffList?: StaffMember[];
    del?: unknown;
    linked?: { membersUrl: string | null };
  } = {},
) {
  const openAccount = vi.fn();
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
      { provide: SetStaffRoleUseCase, useValue: { execute: vi.fn() } },
      { provide: TokenService, useValue: { getProvider: () => (opts.linked ? 'lymon' : 'cognito') } },
      {
        provide: LymonAccountService,
        useValue: { profile: () => of({ membersUrl: opts.linked?.membersUrl }), openAccount },
      },
      { provide: DeleteStaffUseCase, useValue: { execute: deleteExecute } },
      { provide: GetPropertiesUseCase, useValue: { execute: vi.fn().mockReturnValue(of(properties)) } },
    ],
  }).compileComponents();

  TestBed.inject(UserSessionService).setUser({
    userId: 'u-owner',
    email: 'hector@ejemplo.co',
    tenantId: 't1',
    role: opts.role ?? 'ADMIN',
    canManageTeam: opts.canManageTeam,
  });

  const fixture = TestBed.createComponent(StaffManagementComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, deleteExecute, getStaff, openAccount };
}

const button = (el: HTMLElement, text: string) =>
  [...el.querySelectorAll<HTMLElement>('app-ui-button')].find((b) => b.textContent?.includes(text))!;

const names = (el: HTMLElement) =>
  [...el.querySelectorAll('.arr-who')].map((n) => n.textContent?.trim());

afterEach(() => {
  vi.unstubAllGlobals();
  TestBed.resetTestingModule();
});

describe('StaffManagementComponent', () => {
  it('opens the side form from the add button', async () => {
    const { fixture, el } = await setup();
    const cmp = fixture.componentInstance as unknown as { formOpen: () => boolean };
    expect(cmp.formOpen()).toBe(false);

    const add = [...el.querySelectorAll('app-ui-button')].find((b) =>
      b.textContent?.includes('Agregar persona'),
    ) as HTMLElement;
    add.click();

    expect(cmp.formOpen()).toBe(true);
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

  it('lets whoever manages the team change roles, but only the owner delete', async () => {
    const { el } = await setup({ role: 'STAFF', canManageTeam: true });
    const laura = el.querySelectorAll('tbody tr')[1];

    expect(laura.textContent).toContain('Cambiar rol');
    expect(laura.textContent).not.toContain('Eliminar');
    expect(el.querySelectorAll('tbody tr')[0].textContent).not.toContain('Cambiar rol');
  });

  it('doesn’t offer to change the role of someone who also works elsewhere', async () => {
    const { el } = await setup({
      staffList: staff.map((m) => ({ ...m, canEdit: false })),
    });
    expect(el.textContent).not.toContain('Cambiar rol');
  });

  it('keeps people without a role in sight, whatever property is chosen', async () => {
    const eva: StaffMember = { id: 'u-eva', email: 'eva@ejemplo.co', isOwner: false, emailVerified: true };
    const { fixture, el } = await setup({ staffList: [...staff, eva] });

    TestBed.inject(PropertyScopeService).select('p1');
    fixture.detectChanges();

    expect(names(el)).toEqual(['Héctor Díaz', 'Laura Gómez', 'Eva']);
    expect(el.querySelector('.sub')?.textContent).toContain('1 sin rol');
    expect(el.querySelector('tbody tr:last-child')?.textContent).toContain('Espera un rol');

    button(el, 'Asignar rol').click();
    const cmp = fixture.componentInstance as unknown as { editing: () => StaffMember | null };
    expect(cmp.editing()?.id).toBe('u-eva');
  });

  describe('when the hotel enters with the Lymon account', () => {
    const membersUrl = 'https://account.lymon.com.co/account/org/1/members';

    it('invites in Miembros instead of creating a password here', async () => {
      const { el, openAccount } = await setup({ linked: { membersUrl } });
      expect(el.querySelector('.pagehead')?.textContent).not.toContain('Agregar persona');

      button(el, 'Invitar personas').click();
      expect(openAccount).toHaveBeenCalledWith(membersUrl);
    });

    it('tells a manager who can’t invite who does', async () => {
      const { el } = await setup({ role: 'STAFF', canManageTeam: true, linked: { membersUrl: null } });

      expect(el.textContent).not.toContain('Invitar personas');
      expect(el.querySelector('.hint')?.textContent).toContain('Los administradores del espacio');
    });

    it('explains that removing someone here doesn’t take them out of the workspace', async () => {
      // jsdom has no modal <dialog>.
      HTMLDialogElement.prototype.showModal = vi.fn();
      const { fixture, el } = await setup({ linked: { membersUrl } });

      button(el, 'Quitar').click();
      fixture.detectChanges();
      expect(el.textContent).toContain('retírala en Miembros');
    });
  });
});
