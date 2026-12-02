import { InviteStaffDto, Role, RoleAssignment } from '@/domain/tenant/staff/staff.model';
import {
  EMPLOYEE_MESSAGES,
  getEmployeeRoleLabel,
} from '@/domain/tenant/staff/employee-messages.constants';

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

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const v = EMPLOYEE_MESSAGES.validation;

export function isAdminRole(role: Role | undefined): boolean {
  return role?.name.toUpperCase() === 'ADMIN';
}

export function roleLabel(role: Role): string {
  return getEmployeeRoleLabel(role.name);
}

/** Errors of one step (0 based); an empty object means it can go on. */
export function validateStep(step: number, f: MemberForm, adminRole: boolean): MemberErrors {
  const errors: MemberErrors = {};

  if (step === 0) {
    if (!f.fullName.trim()) errors.fullName = v.fullName.required;
    if (!f.document.trim()) errors.document = v.document.required;
    const email = f.email.trim();
    if (!email) errors.email = v.email.required;
    else if (!EMAIL.test(email)) errors.email = v.email.email;
    else if (email.length > 254) errors.email = v.email.maxlength;
    if (!f.password) errors.password = v.password.required;
    else if (f.password.length < 8) errors.password = v.password.minlength;
  }

  if (step === 1 && !f.all && !adminRole && f.propertyIds.length === 0) {
    errors.properties = 'Elige al menos una propiedad, o todas.';
  }

  if (step === 2 && !f.roleId) errors.role = v.roleId.required;

  return errors;
}

/** Admins always work everywhere, whatever was ticked. */
export function buildInvitePayload(f: MemberForm, adminRole: boolean): InviteStaffDto {
  const everywhere = f.all || adminRole;
  const assignment: RoleAssignment = everywhere
    ? { roleId: f.roleId, scope: { type: 'TENANT' } }
    : { roleId: f.roleId, scope: { type: 'PROPERTY', resourceIds: [...f.propertyIds] } };

  return {
    email: f.email.trim().toLowerCase(),
    password: f.password,
    fullName: f.fullName.trim(),
    document: f.document.trim(),
    roleAssignments: [assignment],
  };
}

export function titleCase(text: string): string {
  const t = (text ?? '').toLowerCase().replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
