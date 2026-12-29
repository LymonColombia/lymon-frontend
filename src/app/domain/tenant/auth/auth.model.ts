export type PlanType = 'TRIAL' | 'LYMON_ONE' | 'PLUS' | 'PRIME';

export type UserRole = 'ADMIN' | 'STAFF';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthUser {
  userId: string;
  email: string;
  fullName?: string;
  tenantId: string;
  planType?: PlanType;
  role?: UserRole;
  emailVerified?: boolean;
  /** false for someone in the hotel's team who has no role yet. */
  hasAccess?: boolean;
  /** May add people to the hotel's team and choose their roles. */
  canManageTeam?: boolean;
  /** false for someone whose role is only for some properties. */
  wholeHotel?: boolean;
}

/** Why the Lymon account can't open a hotel right now (the API's 403 and 409 codes). */
export const LYMON_BLOCKS = [
  'WORKSPACE_REQUIRED',
  'PRODUCT_NOT_ENABLED',
  'HOTEL_NOT_READY',
  'HOTEL_NOT_LINKED',
  'USE_LYMON_ACCOUNT',
  'WORKSPACE_CHANGED',
  'NO_ROLE',
] as const;
export type LymonBlock = (typeof LYMON_BLOCKS)[number];

/** A tenant the signed-in person belongs to, offered when they belong to several. */
export interface TenantChoice {
  id: string;
  name: string;
}

/**
 * Where a signed-in person stands with the API: ready to work in a tenant, signed in to Lymon but
 * without a tenant yet, in several tenants and needing to pick one, or in a hotel that the Lymon
 * account can't open now.
 */
export type SessionState =
  | { kind: 'ready'; user: AuthUser }
  | { kind: 'onboarding' }
  | { kind: 'chooseTenant'; tenants: TenantChoice[] }
  | { kind: 'blocked'; reason: LymonBlock };

/** Creates the tenant of someone who signed up with Lymon; they become its owner. */
export interface OnboardRequest {
  tenantName: string;
  planType: PlanType;
}
