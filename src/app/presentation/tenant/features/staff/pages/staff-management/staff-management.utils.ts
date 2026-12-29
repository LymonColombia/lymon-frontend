import { getEmployeeRoleLabel } from '@/domain/tenant/staff/employee-messages.constants';
import { Role, RoleAssignment, StaffMember } from '@/domain/tenant/staff/staff.model';

export interface TeamRow {
  id: string;
  name: string;
  email: string;
  /** Name of the role the person holds; what they do in the place. */
  job: string;
  /** What they can do in LyHost: the account holder, an admin, a regular member, or nothing yet. */
  access: 'owner' | 'admin' | 'member' | 'none';
  accessLabel: string;
  /** Names of the properties the person works in; empty when `allProperties`. */
  properties: string[];
  allProperties: boolean;
  /** Whether whoever is signed in may change their role. */
  canEdit: boolean;
  verified: boolean;
  createdAt: string;
  document: string;
}

const DEFAULT_JOB = 'Miembro del equipo';

const ACCESS_LABELS: Record<TeamRow['access'], string> = {
  owner: 'Titular',
  admin: 'Administrador',
  member: 'Equipo',
  none: 'Sin rol',
};

function accessOf(m: StaffMember, admin: boolean): TeamRow['access'] {
  if (m.isOwner) return 'owner';
  if (admin) return 'admin';
  return m.roleAssignments?.length ? 'member' : 'none';
}

export function memberName(m: StaffMember): string {
  const name = (m.fullName || m.name || '').trim();
  if (name) return name;
  const prefix = (m.email ?? '').split('@')[0] || 'Usuario';
  return prefix
    .split(/[._-]+/)
    .filter(Boolean)
    .map((chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1))
    .join(' ');
}

/** The API sometimes sends `_id` or `userId` instead of `id`. */
export function memberId(m: StaffMember): string {
  const loose = m as StaffMember & { _id?: string; userId?: string };
  return m.id || loose._id || loose.userId || '';
}

/** Whether the member holds the admin role (by flag or by role assignment). */
function isAdmin(m: StaffMember, roles: Role[]): boolean {
  if (m.role === 'ADMIN') return true;
  const admin = roles.find((r) => r.name.toUpperCase() === 'ADMIN');
  return !!admin && (m.roleAssignments ?? []).some((ra) => ra.roleId === admin.id);
}

function worksEverywhere(m: StaffMember): boolean {
  if (m.isOwner || m.role === 'ADMIN') return true;
  return (m.roleAssignments ?? []).some((ra) => ra.scope?.type === 'TENANT');
}

/** Whoever works in every property passes every filter. */
export function worksInProperty(m: StaffMember, propertyId: string): boolean {
  if (worksEverywhere(m)) return true;
  return (m.roleAssignments ?? []).some(
    (ra) =>
      ra.scope?.type === 'PROPERTY' &&
      ((ra.scope.resourceIds ?? []).includes(propertyId) ||
        (ra.scope.resources ?? []).some((r) => r.id === propertyId)),
  );
}

/** Names of the properties a person is assigned to; resolved from the scope or from the id list. */
function assignedPropertyNames(
  assignments: RoleAssignment[],
  propertyNames: ReadonlyMap<string, string>,
): string[] {
  const names = new Set<string>();
  for (const ra of assignments) {
    if (ra.scope?.type !== 'PROPERTY') continue;
    for (const r of ra.scope.resources ?? []) names.add(r.name);
    for (const id of ra.scope.resourceIds ?? []) {
      const name = propertyNames.get(id);
      if (name) names.add(name);
    }
  }
  return [...names];
}

function jobOf(m: StaffMember, roles: Role[]): string {
  if (m.isOwner) return 'Titular de la cuenta';
  const roleId = m.roleAssignments?.[0]?.roleId;
  const role = roles.find((r) => r.id === roleId);
  return getEmployeeRoleLabel(role?.name) || DEFAULT_JOB;
}

export function toTeamRow(
  m: StaffMember,
  roles: Role[],
  propertyNames: ReadonlyMap<string, string>,
): TeamRow {
  const assignments = m.roleAssignments ?? [];
  const everywhere = worksEverywhere(m);
  const access = accessOf(m, isAdmin(m, roles));

  return {
    id: memberId(m),
    name: memberName(m),
    email: m.email,
    job: jobOf(m, roles),
    access,
    accessLabel: ACCESS_LABELS[access],
    properties: everywhere ? [] : assignedPropertyNames(assignments, propertyNames),
    allProperties: everywhere,
    canEdit: m.canEdit ?? true,
    verified: !!m.emailVerified,
    createdAt: m.createdAt ?? '',
    document: m.document ?? 'No registrado',
  };
}

export function peopleLabel(count: number): string {
  return `${count} ${count === 1 ? 'persona' : 'personas'}`;
}
