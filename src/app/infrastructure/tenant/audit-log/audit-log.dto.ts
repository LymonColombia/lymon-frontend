/** One audit entry as `GET /audit` returns it. */
export interface AuditLogItemDto {
  id: string;
  userId: string;
  userEmail: string;
  userName?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  entityName?: string | null;
  metadata?: Record<string, unknown> | null;
  previousValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  ipAddress?: string | null;
  createdAt: string;
}

export interface AuditLogResponseDto {
  data: {
    items?: AuditLogItemDto[] | null;
    total: number;
    page: number;
    limit: number;
  };
}
