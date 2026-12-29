import { Role, StaffMember } from '@/domain/tenant/staff/staff.model';
import { memberName, peopleLabel, toTeamRow, worksInProperty } from './staff-management.utils';

const roles: Role[] = [
  { id: 'r-admin', name: 'ADMIN', permissions: [] },
  { id: 'r-recep', name: 'Recepción', permissions: [] },
];

const member = (over: Partial<StaffMember>): StaffMember => ({
  id: 'm1',
  email: 'laura.gomez@ejemplo.co',
  isOwner: false,
  emailVerified: true,
  ...over,
});

const inProperty = (id: string): StaffMember['roleAssignments'] => [
  { roleId: 'r-recep', scope: { type: 'PROPERTY', resourceIds: [id] } },
];

describe('memberName', () => {
  it('prefers the full name', () => {
    expect(memberName(member({ fullName: ' Laura Gómez ' }))).toBe('Laura Gómez');
  });

  it('falls back to the e-mail prefix', () => {
    expect(memberName(member({}))).toBe('Laura Gomez');
  });
});

describe('worksInProperty', () => {
  it('always includes owners and admins', () => {
    expect(worksInProperty(member({ isOwner: true }), 'p1')).toBe(true);
    expect(worksInProperty(member({ role: 'ADMIN' }), 'p1')).toBe(true);
    expect(
      worksInProperty(member({ roleAssignments: [{ roleId: 'r-admin', scope: { type: 'TENANT' } }] }), 'p1'),
    ).toBe(true);
  });

  it('includes tenant-wide assignments', () => {
    const m = member({ roleAssignments: [{ roleId: 'r-recep', scope: { type: 'TENANT' } }] });
    expect(worksInProperty(m, 'p1')).toBe(true);
  });

  it('leaves out an admin of another property', () => {
    const m = member({
      roleAssignments: [{ roleId: 'r-admin', scope: { type: 'PROPERTY', resourceIds: ['p2'] } }],
    });
    expect(worksInProperty(m, 'p1')).toBe(false);
  });

  it('matches property scope by id or by resource', () => {
    expect(worksInProperty(member({ roleAssignments: inProperty('p1') }), 'p1')).toBe(true);
    expect(worksInProperty(member({ roleAssignments: inProperty('p1') }), 'p2')).toBe(false);
    const byResource = member({
      roleAssignments: [{ roleId: 'r-recep', scope: { type: 'PROPERTY', resources: [{ id: 'p2', name: 'Casa' }] } }],
    });
    expect(worksInProperty(byResource, 'p2')).toBe(true);
  });

  it('leaves out people with no assignment', () => {
    expect(worksInProperty(member({}), 'p1')).toBe(false);
  });
});

describe('toTeamRow', () => {
  const names = new Map([['p1', 'Casa Laureles'], ['p2', 'Hostal Centro'], ['p3', 'Mar Azul']]);

  it('marks the owner', () => {
    const row = toTeamRow(member({ isOwner: true, fullName: 'Héctor' }), roles, names);
    expect(row).toMatchObject({ access: 'owner', accessLabel: 'Titular', allProperties: true });
  });

  it('marks admins and shows every property', () => {
    const row = toTeamRow(member({ role: 'ADMIN' }), roles, names);
    expect(row).toMatchObject({ access: 'admin', accessLabel: 'Administrador', allProperties: true });
  });

  it('uses the role name as the job and lists the properties', () => {
    const row = toTeamRow(
      member({
        roleAssignments: [
          { roleId: 'r-recep', scope: { type: 'PROPERTY', resourceIds: ['p1', 'p2'] } },
        ],
      }),
      roles,
      names,
    );
    expect(row.job).toBe('Recepción');
    expect(row.access).toBe('member');
    expect(row.properties).toEqual(['Casa Laureles', 'Hostal Centro']);
    expect(row.allProperties).toBe(false);
  });

  it('shows "Miembro del equipo" without a role and not-verified as pending', () => {
    const row = toTeamRow(member({ emailVerified: false }), roles, names);
    expect(row.job).toBe('Miembro del equipo');
    expect(row).toMatchObject({ access: 'none', accessLabel: 'Sin rol' });
    expect(row.verified).toBe(false);
    expect(row.document).toBe('No registrado');
  });
});

describe('peopleLabel', () => {
  it('pluralizes', () => {
    expect(peopleLabel(1)).toBe('1 persona');
    expect(peopleLabel(0)).toBe('0 personas');
    expect(peopleLabel(4)).toBe('4 personas');
  });
});
