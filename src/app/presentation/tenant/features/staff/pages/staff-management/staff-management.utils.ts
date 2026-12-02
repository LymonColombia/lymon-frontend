import { Role, StaffMember } from '@/domain/tenant/staff/staff.model';

export interface TeamRow {
  id: string;
  name: string;
  email: string;
  /** Name of the role the person holds; what they do in the place. */
  job: string;
  /** What they can do in LyHost: the account holder, an admin, or a regular member. */
  access: 'owner' | 'admin' | 'member';
  accessLabel: string;
  /** Names of the properties the person works in; empty when `allProperties`. */
  properties: string[];
  allProperties: boolean;
  verified: boolean;
  createdAt: string;
  document: string;
}

const DEFAULT_JOB = 'Miembro del equipo';

const ACCESS_LABELS: Record<TeamRow['access'], string> = {
  owner: 'Titular',
  admin: 'Administrador',
  member: 'Equipo',
};

function accessOf(m: StaffMember, admin: boolean): TeamRow['access'] {
  if (m.isOwner) return 'owner';
  if (admin) return 'admin';
  return 'member';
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

/** Owners, admins and tenant-wide assignments see every property, so every filter includes them. */
export function worksInProperty(m: StaffMember, roles: Role[], propertyId: string): boolean {
  if (m.isOwner || isAdmin(m, roles)) return true;
  return (m.roleAssignments ?? []).some(
    (ra) =>
      ra.scope?.type === 'TENANT' ||
      (ra.scope?.type === 'PROPERTY' &&
        ((ra.scope.resourceIds ?? []).includes(propertyId) ||
          (ra.scope.resources ?? []).some((r) => r.id === propertyId))),
  );
}

export function toTeamRow(
  m: StaffMember,
  roles: Role[],
  propertyNames: ReadonlyMap<string, string>,
): TeamRow {
  const roleNames = new Map(roles.map((r) => [r.id, r.name]));
  const assignments = m.roleAssignments ?? [];
  const admin = isAdmin(m, roles);
  const everywhere = m.isOwner || admin || assignments.some((ra) => ra.scope?.type === 'TENANT');

  const names = new Set<string>();
  if (!everywhere) {
    for (const ra of assignments) {
      if (ra.scope?.type !== 'PROPERTY') continue;
      for (const r of ra.scope.resources ?? []) names.add(r.name);
      for (const id of ra.scope.resourceIds ?? []) {
        const name = propertyNames.get(id);
        if (name) names.add(name);
      }
    }
  }

  const roleId = assignments[0]?.roleId;
  const access = accessOf(m, admin);

  return {
    id: memberId(m),
    name: memberName(m),
    email: m.email,
    job: m.isOwner ? 'Titular de la cuenta' : (roleId && roleNames.get(roleId)) || DEFAULT_JOB,
    access,
    accessLabel: ACCESS_LABELS[access],
    properties: [...names],
    allProperties: everywhere,
    verified: !!m.emailVerified,
    createdAt: m.createdAt ?? '',
    document: m.document ?? 'No registrado',
  };
}

export function peopleLabel(count: number): string {
  return `${count} ${count === 1 ? 'persona' : 'personas'}`;
}
