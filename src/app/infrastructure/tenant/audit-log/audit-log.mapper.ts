import {
  AuditAction,
  AuditEntityType,
  AuditLogEntry,
  AuditLogResponse,
} from '@/domain/tenant/audit-log/audit-log.model';
import { AuditLogItemDto, AuditLogResponseDto } from '@/infrastructure/tenant/audit-log/audit-log.dto';

export class AuditLogMapper {
  static toAuditLogResponse(raw: AuditLogResponseDto): AuditLogResponse {
    return {
      items: (raw.data.items ?? []).map((item) => AuditLogMapper.toEntry(item)),
      total: raw.data.total,
      page: raw.data.page,
      limit: raw.data.limit,
    };
  }

  private static toEntry(item: AuditLogItemDto): AuditLogEntry {
    return {
      id: item.id,
      userId: item.userId,
      userEmail: item.userEmail,
      userName: item.userName ?? undefined,
      // the API validates both against its enums; a value newer than this client still renders
      action: item.action as AuditAction,
      entityType: item.entityType as AuditEntityType,
      entityId: item.entityId ?? undefined,
      entityName: item.entityName ?? undefined,
      metadata: item.metadata ?? undefined,
      previousValue: item.previousValue ?? undefined,
      newValue: item.newValue ?? undefined,
      ipAddress: item.ipAddress ?? undefined,
      createdAt: item.createdAt,
    };
  }
}
