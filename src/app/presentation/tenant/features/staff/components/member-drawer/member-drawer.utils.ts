import { InviteStaffDto, Role, RoleAssignment, StaffMember } from '@/domain/tenant/staff/staff.model';
import {
  EMPLOYEE_MESSAGES,
  getEmployeeRoleLabel,
} from '@/domain/tenant/staff/employee-messages.constants';
import { memberName } from '@/presentation/tenant/features/staff/pages/staff-management/staff-management.utils';

export const STEPS = ['Datos', 'Propiedades', 'Rol', 'Resumen'] as const;

export interface MemberForm {
  fullName: string;
  document: string;
  email: string;
  password: string;
  /** Works in every property, including the ones added later. */
  all: boolean;
  propertyIds: string[];
  roleId: string;
}

export type MemberErrors = Partial<Record<'fullName' | 'document' | 'email' | 'password' | 'properties' | 'role', string>>;

export const EMPTY_FORM: MemberForm = {
  fullName: '',
  document: '',
  email: '',
  password: '',
  all: false,
  propertyIds: [],
  roleId: '',
};

// Domain labels exclude dots, so each dot has one way to match and the check stays linear.
const EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
const v = EMPLOYEE_MESSAGES.validation;

export function isAdminRole(role: Role | undefined): boolean {
  return role?.name.toUpperCase() === 'ADMIN';
}

export function roleLabel(role: Role): string {
  return getEmployeeRoleLabel(role.name);
}

function validateEmail(raw: string): string | undefined {
  const email = raw.trim();
  if (!email) return v.email.required;
  if (!EMAIL.test(email)) return v.email.email;
  if (email.length > 254) return v.email.maxlength;
  return undefined;
}

function validatePassword(password: string): string | undefined {
  if (!password) return v.password.required;
  if (password.length < 8) return v.password.minlength;
  return undefined;
}

function validateDataStep(f: MemberForm): MemberErrors {
  const errors: MemberErrors = {};
  if (!f.fullName.trim()) errors.fullName = v.fullName.required;
  if (!f.document.trim()) errors.document = v.document.required;
  const email = validateEmail(f.email);
  if (email) errors.email = email;
  const password = validatePassword(f.password);
  if (password) errors.password = password;
  return errors;
}

/** Errors of one step (0 based); an empty object means it can go on. */
export function validateStep(step: number, f: MemberForm, adminRole: boolean): MemberErrors {
  if (step === 0) return validateDataStep(f);

  if (step === 1 && !f.all && !adminRole && f.propertyIds.length === 0) {
    return { properties: 'Elige al menos una propiedad, o todas.' };
  }

  if (step === 2 && !f.roleId) return { role: v.roleId.required };

  return {};
}

/** Admins always work everywhere, whatever was ticked. */
export function buildAssignment(f: MemberForm, adminRole: boolean): RoleAssignment {
  return f.all || adminRole
    ? { roleId: f.roleId, scope: { type: 'TENANT' } }
    : { roleId: f.roleId, scope: { type: 'PROPERTY', resourceIds: [...f.propertyIds] } };
}

/** The form of someone already in the team, with the role they have now. */
export function formOf(m: StaffMember): MemberForm {
  const current = m.roleAssignments?.[0];
  return {
    ...EMPTY_FORM,
    fullName: memberName(m),
    email: m.email,
    all: current?.scope.type === 'TENANT',
    propertyIds: current?.scope.type === 'PROPERTY' ? [...(current.scope.resourceIds ?? [])] : [],
    roleId: current?.roleId ?? '',
  };
}

export function buildInvitePayload(f: MemberForm, adminRole: boolean): InviteStaffDto {
  return {
    email: f.email.trim().toLowerCase(),
    password: f.password,
    fullName: f.fullName.trim(),
    document: f.document.trim(),
    roleAssignments: [buildAssignment(f, adminRole)],
  };
}

export function titleCase(text: string): string {
  const t = (text ?? '').toLowerCase().replaceAll('_', ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
