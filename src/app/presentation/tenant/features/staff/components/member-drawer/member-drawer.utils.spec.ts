import { Role } from '@/domain/tenant/staff/staff.model';
import {
  EMPTY_FORM,
  MemberForm,
  buildInvitePayload,
  isAdminRole,
  titleCase,
  validateStep,
} from './member-drawer.utils';

const form = (over: Partial<MemberForm> = {}): MemberForm => ({
  ...EMPTY_FORM,
  fullName: 'Laura Gómez',
  document: '1017',
  email: 'Laura@Ejemplo.co ',
  password: 'secreto123',
  roleId: 'r1',
  ...over,
});

describe('validateStep', () => {
  it('asks for every field of the first step', () => {
    expect(Object.keys(validateStep(0, EMPTY_FORM, false)).sort()).toEqual(
      ['document', 'email', 'fullName', 'password'],
    );
    expect(validateStep(0, form(), false)).toEqual({});
  });

  it('checks e-mail shape and password length', () => {
    expect(validateStep(0, form({ email: 'laura' }), false).email).toContain('válida');
    expect(validateStep(0, form({ password: 'corta' }), false).password).toContain('8');
  });

  it('wants a property, or all, or an admin role', () => {
    expect(validateStep(1, form(), false).properties).toBeTruthy();
    expect(validateStep(1, form({ all: true }), false)).toEqual({});
    expect(validateStep(1, form({ propertyIds: ['p1'] }), false)).toEqual({});
    expect(validateStep(1, form(), true)).toEqual({});
  });

  it('wants a role', () => {
    expect(validateStep(2, form({ roleId: '' }), false).role).toBeTruthy();
    expect(validateStep(2, form(), false)).toEqual({});
  });
});

describe('buildInvitePayload', () => {
  it('scopes to the chosen properties', () => {
    const p = buildInvitePayload(form({ propertyIds: ['p1', 'p2'] }), false);
    expect(p).toEqual({
      email: 'laura@ejemplo.co',
      password: 'secreto123',
      fullName: 'Laura Gómez',
      document: '1017',
      roleAssignments: [{ roleId: 'r1', scope: { type: 'PROPERTY', resourceIds: ['p1', 'p2'] } }],
    });
  });

  it('scopes to the whole tenant for "all" and for admins', () => {
    expect(buildInvitePayload(form({ all: true }), false).roleAssignments).toEqual([
      { roleId: 'r1', scope: { type: 'TENANT' } },
    ]);
    expect(buildInvitePayload(form({ propertyIds: ['p1'] }), true).roleAssignments).toEqual([
      { roleId: 'r1', scope: { type: 'TENANT' } },
    ]);
  });
});

describe('helpers', () => {
  it('spots the admin role', () => {
    const role = (name: string): Role => ({ id: 'x', name, permissions: [] });
    expect(isAdminRole(role('admin'))).toBe(true);
    expect(isAdminRole(role('Recepción'))).toBe(false);
    expect(isAdminRole(undefined)).toBe(false);
  });

  it('title-cases property types', () => {
    expect(titleCase('CASA_DE_CAMPO')).toBe('Casa de campo');
    expect(titleCase('HOTEL')).toBe('Hotel');
  });
});
