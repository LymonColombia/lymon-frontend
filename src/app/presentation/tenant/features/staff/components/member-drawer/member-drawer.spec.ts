import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { MemberDrawerComponent } from './member-drawer';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { Role, StaffMember } from '@/domain/tenant/staff/staff.model';
import { AddStaffUseCase } from '@/domain/tenant/staff/use-cases/add-staff.use-case';
import { SetStaffRoleUseCase } from '@/domain/tenant/staff/use-cases/set-staff-role.use-case';
import { GetRolesUseCase } from '@/domain/tenant/staff/use-cases/get-roles.use-case';
import { UserSessionService } from '@/infrastructure/tenant/services/user-session.service';
import { ToastService } from '@/presentation/tenant/services/toast.service';

const roles: Role[] = [
  { id: 'r-admin', name: 'ADMIN', permissions: ['a', 'b', 'c'] },
  { id: 'r-recep', name: 'Recepción', permissions: ['a', 'b'] },
];

interface Cmp {
  step: () => number;
  form: () => { fullName: string; propertyIds: string[]; roleId: string; all: boolean };
  errors: () => Record<string, string | undefined>;
  summary: () => string;
  set: (k: string, v: unknown) => void;
  toggleProperty: (id: string) => void;
  next: () => void;
  back: () => void;
}

async function setup(addResult: unknown = of({}), person: StaffMember | null = null) {
  const setRole = vi.fn().mockReturnValue(addResult);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  const add = vi.fn().mockReturnValue(addResult);
  await TestBed.configureTestingModule({
    imports: [MemberDrawerComponent],
    providers: [
      { provide: AddStaffUseCase, useValue: { execute: add } },
      { provide: SetStaffRoleUseCase, useValue: { execute: setRole } },
      { provide: GetRolesUseCase, useValue: { execute: vi.fn().mockReturnValue(of(roles)) } },
      {
        provide: GetPropertiesUseCase,
        useValue: {
          execute: vi.fn().mockReturnValue(
            of([
              { id: 'p1', name: 'Casa Laureles', propertyType: 'HOTEL', city: 'Medellín' },
              { id: 'p2', name: 'Hostal Centro', propertyType: 'HOSTAL', city: 'Medellín' },
            ]),
          ),
        },
      },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(MemberDrawerComponent);
  fixture.componentRef.setInput('person', person);
  fixture.componentRef.setInput('open', true);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const cmp = fixture.componentInstance as unknown as Cmp;
  const created = vi.fn();
  fixture.componentInstance.saved.subscribe(created);
  return { fixture, cmp, add, setRole, created };
}

function fillStepOne(cmp: Cmp) {
  cmp.set('fullName', 'Laura Gómez');
  cmp.set('document', '1017');
  cmp.set('email', 'laura@ejemplo.co');
  cmp.set('password', 'secreto123');
}

beforeEach(() => {
  // jsdom has no modal <dialog>; a plain open flag is enough here.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  TestBed.resetTestingModule();
});

describe('MemberDrawerComponent', () => {
  it('starts on the first step with nothing shown as wrong', async () => {
    const { cmp } = await setup();
    expect(cmp.step()).toBe(0);
    expect(cmp.errors()).toEqual({});
  });

  it('stays on a step and shows its errors until it is valid', async () => {
    const { cmp } = await setup();
    cmp.next();
    expect(cmp.step()).toBe(0);
    expect(cmp.errors()['fullName']).toBeTruthy();
    expect(cmp.errors()['password']).toBeTruthy();

    fillStepOne(cmp);
    expect(cmp.errors()).toEqual({});
    cmp.next();
    expect(cmp.step()).toBe(1);
  });

  it('needs a property (or all), then a role', async () => {
    const { cmp } = await setup();
    fillStepOne(cmp);
    cmp.next();

    cmp.next();
    expect(cmp.step()).toBe(1);
    expect(cmp.errors()['properties']).toBeTruthy();

    cmp.toggleProperty('p1');
    cmp.next();
    expect(cmp.step()).toBe(2);

    cmp.next();
    expect(cmp.step()).toBe(2);
    expect(cmp.errors()['role']).toBeTruthy();

    cmp.set('roleId', 'r-recep');
    cmp.next();
    expect(cmp.step()).toBe(3);
    expect(cmp.summary()).toContain('Laura');
    expect(cmp.summary()).toContain('Casa Laureles');
  });

  it('goes back', async () => {
    const { cmp } = await setup();
    fillStepOne(cmp);
    cmp.next();
    cmp.back();
    expect(cmp.step()).toBe(0);
  });

  it('creates the person, closes and tells the list to reload', async () => {
    const { fixture, cmp, add, created } = await setup();
    const toast = vi.spyOn(TestBed.inject(ToastService), 'success');
    fillStepOne(cmp);
    cmp.next();
    cmp.toggleProperty('p2');
    cmp.next();
    cmp.set('roleId', 'r-recep');
    cmp.next();
    cmp.next();

    expect(add).toHaveBeenCalledWith({
      email: 'laura@ejemplo.co',
      password: 'secreto123',
      fullName: 'Laura Gómez',
      document: '1017',
      roleAssignments: [{ roleId: 'r-recep', scope: { type: 'PROPERTY', resourceIds: ['p2'] } }],
    });
    expect(toast).toHaveBeenCalled();
    expect(created).toHaveBeenCalled();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('admins are created for the whole account', async () => {
    const { cmp, add } = await setup();
    fillStepOne(cmp);
    cmp.next();
    cmp.set('all', true);
    cmp.next();
    cmp.set('roleId', 'r-admin');
    cmp.next();
    cmp.next();

    expect(add.mock.calls[0][0].roleAssignments).toEqual([
      { roleId: 'r-admin', scope: { type: 'TENANT' } },
    ]);
  });

  it('sends the person back to the e-mail when it is taken (409)', async () => {
    const { cmp, created } = await setup(
      throwError(() => new HttpErrorResponse({ status: 409 })),
    );
    fillStepOne(cmp);
    cmp.next();
    cmp.set('all', true);
    cmp.next();
    cmp.set('roleId', 'r-recep');
    cmp.next();
    cmp.next();

    expect(cmp.step()).toBe(0);
    expect(cmp.errors()['email']).toContain('Ya existe');
    expect(created).not.toHaveBeenCalled();

    cmp.set('email', 'otra@ejemplo.co');
    expect(cmp.errors()['email']).toBeUndefined();
  });

  it('starts clean each time it opens', async () => {
    const { fixture, cmp } = await setup();
    fillStepOne(cmp);
    cmp.next();
    expect(cmp.step()).toBe(1);

    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();

    expect(cmp.step()).toBe(0);
    expect(cmp.form().fullName).toBe('');
  });

  describe('for someone already in the team', () => {
    const eva: StaffMember = { id: 'u-eva', email: 'eva@ejemplo.co', isOwner: false, emailVerified: true };

    it('starts at the properties and gives them a role', async () => {
      const { fixture, cmp, add, setRole, created } = await setup(of({}), eva);
      expect(fixture.nativeElement.textContent).toContain('Rol de Eva');
      expect(fixture.nativeElement.textContent).toContain('Paso 1 de 3');

      cmp.back();
      expect(cmp.step()).toBe(1);
      cmp.toggleProperty('p1');
      cmp.next();
      cmp.set('roleId', 'r-recep');
      cmp.next();
      expect(cmp.summary()).toBe('Eva entrará a LyHost como Recepción en Casa Laureles.');
      cmp.next();

      expect(setRole).toHaveBeenCalledWith('u-eva', {
        roleId: 'r-recep',
        scope: { type: 'PROPERTY', resourceIds: ['p1'] },
      });
      expect(add).not.toHaveBeenCalled();
      expect(created).toHaveBeenCalled();
    });

    it('shows the role they have, and warns that it is replaced', async () => {
      const { fixture, cmp } = await setup(of({}), {
        ...eva,
        roleAssignments: [{ roleId: 'r-recep', scope: { type: 'PROPERTY', resourceIds: ['p2'] } }],
      });
      expect(cmp.form()).toMatchObject({ roleId: 'r-recep', propertyIds: ['p2'], all: false });

      cmp.next();
      cmp.next();
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Rol de Eva');
      expect(fixture.nativeElement.textContent).toContain('Reemplaza el rol');
      expect(fixture.nativeElement.textContent).not.toContain('contraseña');
    });
  });

  it('offers only their properties, and no admin role, to a manager of some', async () => {
    const { fixture, cmp } = await setup();
    TestBed.inject(UserSessionService).setUser({
      userId: 'u1',
      email: 'leo@ejemplo.co',
      tenantId: 't1',
      canManageTeam: true,
      wholeHotel: false,
    });
    cmp.set('fullName', 'Eva Ruiz');
    const options = (cmp as unknown as { roleOptions: () => { id: string }[] }).roleOptions();
    expect(options.map((r) => r.id)).toEqual(['r-recep']);
    expect(fixture.nativeElement.textContent).not.toContain('Todas las propiedades');
  });
});
