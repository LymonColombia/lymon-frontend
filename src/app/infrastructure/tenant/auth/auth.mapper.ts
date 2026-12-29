import {
  AuthUser,
  LYMON_BLOCKS,
  LymonBlock,
  SessionState,
  TenantChoice,
} from '@/domain/tenant/auth/auth.model';

/** GET /auth/me body. */
export interface MeDto {
  data: AuthUser;
}

/** 403 body the API sends when the session can't be used as is. */
export interface SessionErrorDto {
  code?: 'ONBOARDING_REQUIRED' | 'TENANT_SELECTION_REQUIRED' | LymonBlock;
  tenants?: TenantChoice[];
}

export class AuthMapper {
  static toReadySession(raw: MeDto): SessionState {
    const { userId, email, tenantId, planType, role, emailVerified, hasAccess } = raw.data;
    const { fullName, canManageTeam, wholeHotel } = raw.data;
    return {
      kind: 'ready',
      user: {
        userId,
        email,
        fullName,
        tenantId,
        planType,
        role,
        emailVerified,
        hasAccess,
        canManageTeam,
        wholeHotel,
      },
    };
  }

  /** The session state a 403 stands for, or null when it's an ordinary 403. */
  static toBlockedSession(error: SessionErrorDto | null | undefined): SessionState | null {
    if (error?.code === 'ONBOARDING_REQUIRED') return { kind: 'onboarding' };
    if (error?.code === 'TENANT_SELECTION_REQUIRED') {
      return { kind: 'chooseTenant', tenants: error.tenants ?? [] };
    }
    const reason = AuthMapper.toLymonBlock(error);
    return reason && { kind: 'blocked', reason };
  }

  static toLymonBlock(error: SessionErrorDto | null | undefined): LymonBlock | null {
    return LYMON_BLOCKS.find((code) => code === error?.code) ?? null;
  }
}
