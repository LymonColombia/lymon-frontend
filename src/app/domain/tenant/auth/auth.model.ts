export type PlanType = 'TRIAL' | 'LYMON_ONE' | 'PLUS' | 'PRIME';

export type UserRole = 'ADMIN' | 'STAFF';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthUser {
  userId: string;
  email: string;
  tenantId: string;
  planType?: PlanType;
  role?: UserRole;
  emailVerified?: boolean;
}

/** A tenant the signed-in person belongs to, offered when they belong to several. */
export interface TenantChoice {
  id: string;
  name: string;
}

/**
 * Where a signed-in person stands with the API: ready to work in a tenant, signed in to Lymon but
 * without a tenant yet, or in several tenants and needing to pick one.
 */
export type SessionState =
  | { kind: 'ready'; user: AuthUser }
  | { kind: 'onboarding' }
  | { kind: 'chooseTenant'; tenants: TenantChoice[] };

/** Creates the tenant of someone who signed up with Lymon; they become its owner. */
export interface OnboardRequest {
  tenantName: string;
  planType: PlanType;
}
