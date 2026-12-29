import { Routes } from '@angular/router';
import { PROPERTY_SCOPE_ROUTE_DATA } from '@/presentation/tenant/services/property-scope.service';
import { adminGuard } from '@/infrastructure/tenant/guards/admin.guard';
import { lymonLoginGuard } from '@/infrastructure/tenant/guards/lymon-login.guard';
import { ownProfileGuard, ownTeamGuard } from '@/infrastructure/tenant/guards/own-profile.guard';
import { TenantShellComponent } from '@/presentation/tenant/layout/tenant-shell/tenant-shell';
import { LoginComponent } from '@/presentation/tenant/features/auth/pages/login/login';
import { provideTranslocoScope } from '@jsverse/transloco';
import { AUTH_SCOPE, loadAuth } from '@/presentation/tenant/features/auth/i18n/auth-i18n';
import { RegisterComponent } from '@/presentation/tenant/features/auth/pages/register/register';
import { AuthCallbackComponent } from '@/presentation/tenant/features/auth/pages/auth-callback/auth-callback';
import { EnterComponent } from '@/presentation/tenant/features/auth/pages/enter/enter';
import { SelectTenantComponent } from '@/presentation/tenant/features/auth/pages/select-tenant/select-tenant';
import { DashboardComponent } from '@/presentation/tenant/features/dashboard/pages/dashboard/dashboard';
import { PropertiesComponent } from '@/presentation/tenant/features/properties/pages/properties/properties';
import { InventoryComponent } from '@/presentation/tenant/features/inventory/pages/inventory/inventory';
import { PropertyUnitsComponent } from '@/presentation/tenant/features/units/pages/property-units/property-units';
import { RegisterEmployeeComponent } from '@/presentation/tenant/features/staff/pages/register-employee/register-employee';
import { StaffManagementComponent } from '@/presentation/tenant/features/staff/pages/staff-management/staff-management';
import { ShiftBoardComponent } from '@/presentation/tenant/features/shifts/pages/shift-board/shift-board';
import { GuestsCrmComponent } from '@/presentation/tenant/features/crm/pages/guests-crm/guests-crm';
import { GuestProfileComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile';
import { CreateIncidentReportComponent } from '@/presentation/tenant/features/incidents/pages/create-incident-report/create-incident-report';
import { EditIncidentReportComponent } from '@/presentation/tenant/features/incidents/pages/edit-incident-report/edit-incident-report';
import { IncidentReportListComponent } from '@/presentation/tenant/features/incidents/pages/incident-report-list/incident-report-list';
import { TenantReservations } from '@/presentation/tenant/features/reservations/pages/reservation-list/reservation-list';
import { TenantSettingsComponent } from '@/presentation/tenant/features/settings/pages/settings/settings';
import { PlansComponent } from '@/presentation/tenant/features/plans/pages/plans/plans';
import { AuditLogComponent } from '@/presentation/tenant/features/audit-log/pages/audit-log/audit-log';
import { GuestReportComponent } from '@/presentation/tenant/features/reports/pages/guest-report/guest-report';
import { StorageTestComponent } from '@/presentation/tenant/features/storage-test/pages/storage-test/storage-test';

/**
 * Admin back office. Sign-in happens on the shared Lymon login (Cognito): /login and /register
 * go straight there (sign in / create the Lymon account, see lymonLoginGuard) and /auth/callback
 * brings people back. Signed in without a tenant yet: /register (the onboarding stepper). In
 * several tenants: /select-tenant. Everything else hangs off the /admin shell.
 *
 * Hotels linked to the Lymon account come in through /entrar instead, already signed in.
 */
export const tenantRoutes: Routes = [
  {
    path: 'login',
    component: LoginComponent,
    canActivate: [lymonLoginGuard('signIn'), loadAuth],
    providers: [provideTranslocoScope(AUTH_SCOPE)],
  },
  {
    path: 'auth/callback',
    component: AuthCallbackComponent,
    canActivate: [loadAuth],
    providers: [provideTranslocoScope(AUTH_SCOPE)],
  },
  {
    path: 'register',
    component: RegisterComponent,
    canActivate: [lymonLoginGuard('signUp'), loadAuth],
    providers: [provideTranslocoScope(AUTH_SCOPE)],
  },
  {
    path: 'entrar',
    component: EnterComponent,
    canActivate: [loadAuth],
    providers: [provideTranslocoScope(AUTH_SCOPE)],
  },
  {
    path: 'select-tenant',
    component: SelectTenantComponent,
    canActivate: [adminGuard, loadAuth],
    providers: [provideTranslocoScope(AUTH_SCOPE)],
  },

  {
    path: 'admin',
    component: TenantShellComponent,
    canActivate: [adminGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: DashboardComponent, data: { [PROPERTY_SCOPE_ROUTE_DATA]: true } },
      { path: 'properties', component: PropertiesComponent },
      { path: 'properties/:propertyId/inventory', component: InventoryComponent },
      // a property rented whole: its sheet, the same page as the rooms view without the picker
      { path: 'properties/:propertyId', component: PropertyUnitsComponent },
      { path: 'units', component: PropertyUnitsComponent, data: { [PROPERTY_SCOPE_ROUTE_DATA]: true } },
      { path: 'staff', component: StaffManagementComponent, data: { [PROPERTY_SCOPE_ROUTE_DATA]: true } },
      { path: 'staff/new', component: RegisterEmployeeComponent, canActivate: [ownTeamGuard] },
      { path: 'shifts', component: ShiftBoardComponent, data: { [PROPERTY_SCOPE_ROUTE_DATA]: true } },
      { path: 'crm/guests', component: GuestsCrmComponent, data: { [PROPERTY_SCOPE_ROUTE_DATA]: true } },
      { path: 'crm/guests/:guestId', component: GuestProfileComponent },
      { path: 'incidents', component: IncidentReportListComponent },
      { path: 'incidents/new', component: CreateIncidentReportComponent },
      { path: 'incidents/:id/edit', component: EditIncidentReportComponent },
      // Experiences are off for now; the feature's code stays in features/experiences. To bring them
      // back, route experiences, experiences/new (above :id), experiences/:id and experiences/:id/edit.
      { path: 'reservations', component: TenantReservations },
      { path: 'settings', component: TenantSettingsComponent, canActivate: [ownProfileGuard] },
      { path: 'plans', component: PlansComponent },
      { path: 'reports', component: GuestReportComponent, data: { [PROPERTY_SCOPE_ROUTE_DATA]: true } },
      { path: 'audit-log', component: AuditLogComponent },
      { path: 'storage-test', component: StorageTestComponent },
      { path: 'change-password', redirectTo: 'settings', pathMatch: 'full' },
      { path: 'tenant-profile', redirectTo: 'settings', pathMatch: 'full' },
    ],
  },
];
