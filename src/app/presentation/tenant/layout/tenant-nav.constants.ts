/** ng-icons names of the nav entries; each component registers them with provideIcons. */
export const NAV_ICONS = {
  home: 'bootstrapGrid',
  ops: 'bootstrapCalendar',
  team: 'bootstrapPeople',
  biz: 'bootstrapBarChart',
} as const;

export interface NavItem {
  label: string;
  route: string;
}

export interface NavDivision {
  id: string;
  label: string;
  icon: string;
  items: NavItem[];
}

export const NAV_HOME: NavItem = { label: 'Inicio', route: '/admin/dashboard' };

export const NAV_DIVISIONS: NavDivision[] = [
  {
    id: 'ops',
    label: 'Operación',
    icon: NAV_ICONS.ops,
    items: [
      { label: 'Reservas', route: '/admin/reservations' },
      { label: 'Unidades', route: '/admin/units' },
      { label: 'Huéspedes', route: '/admin/crm/guests' },
      { label: 'Experiencias', route: '/admin/experiences' },
    ],
  },
  {
    id: 'team',
    label: 'Equipo',
    icon: NAV_ICONS.team,
    items: [
      { label: 'Empleados', route: '/admin/staff' },
      { label: 'Turnos', route: '/admin/shifts' },
      { label: 'Novedades laborales', route: '/admin/incidents' },
    ],
  },
  {
    id: 'biz',
    label: 'Negocio',
    icon: NAV_ICONS.biz,
    items: [
      { label: 'Propiedades', route: '/admin/properties' },
      { label: 'Auditoría', route: '/admin/audit-log' },
    ],
  },
];

/** Admin routes outside the nav that still need a breadcrumb label. */
const EXTRA_ROUTE_LABELS: NavItem[] = [
  { label: 'Configuración', route: '/admin/settings' },
  { label: 'Planes', route: '/admin/plans' },
];

export const SETTINGS_ROUTE = '/admin/settings';
export const PLANS_ROUTE = '/admin/plans';
export const PROPERTIES_ROUTE = '/admin/properties';

const isUnder = (url: string, route: string): boolean => url === route || url.startsWith(`${route}/`);

/** The division whose items own the url, if any. */
export function findNavDivision(rawUrl: string): NavDivision | undefined {
  // query and fragment are view state (filters, tabs), not where we are
  const url = rawUrl.split(/[?#]/)[0];
  return NAV_DIVISIONS.find((d) => d.items.some((it) => isUnder(url, it.route)));
}

/** Breadcrumb for the url: the division (when any) and the module label. */
export function navCrumb(rawUrl: string): { division: string; page: string } {
  const url = rawUrl.split(/[?#]/)[0];
  const division = findNavDivision(url);
  const item = [NAV_HOME, ...NAV_DIVISIONS.flatMap((d) => d.items), ...EXTRA_ROUTE_LABELS].find((it) =>
    isUnder(url, it.route),
  );
  return { division: division?.label ?? '', page: item?.label ?? '' };
}
