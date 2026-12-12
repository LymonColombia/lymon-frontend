/** Every action the backend records; mirrors its `AuditAction` enum. */
export type AuditAction =
  | 'AUTH_LOGIN'
  | 'TENANT_REGISTERED'
  | 'TENANT_PROFILE_UPDATED'
  | 'USER_INVITED'
  | 'USER_PASSWORD_CHANGED'
  | 'USER_EMAIL_VERIFIED'
  | 'USER_UPDATED'
  | 'PROPERTY_CREATED'
  | 'PROPERTY_UPDATED'
  | 'PROPERTY_DELETED'
  | 'UNIT_CREATED'
  | 'UNIT_UPDATED'
  | 'UNIT_DELETED'
  | 'INCIDENT_REPORT_CREATED'
  | 'INCIDENT_REPORT_UPDATED'
  | 'INCIDENT_REPORT_DELETED'
  | 'RESERVATION_CREATED'
  | 'RESERVATION_CONFIRMED'
  | 'RESERVATION_UPDATED'
  | 'RESERVATION_CANCELLED'
  | 'RESERVATION_CHECKED_IN'
  | 'RESERVATION_CHECKED_OUT'
  | 'RESERVATION_NO_SHOW'
  | 'RESERVATION_PAID'
  | 'SHIFT_CREATED'
  | 'SHIFT_UPDATED'
  | 'SHIFT_DELETED'
  | 'SUPPLIER_CREATED'
  | 'SUPPLIER_UPDATED'
  | 'SUPPLIER_DELETED'
  | 'EXPERIENCE_CREATED'
  | 'EXPERIENCE_UPDATED'
  | 'EXPERIENCE_DELETED'
  | 'EXPERIENCE_PURCHASED'
  | 'CART_CHECKED_OUT'
  | 'UNIT_RATING_CREATED'
  | 'GUEST_NOTE_CREATED'
  | 'GUEST_NOTE_UPDATED'
  | 'GUEST_NOTE_DELETED'
  | 'GUEST_NOTE_PIN_TOGGLED'
  | 'GUEST_TAGS_ASSIGNED'
  | 'GUEST_CATEGORIES_ASSIGNED'
  | 'GUEST_CATEGORY_CREATED'
  | 'GUEST_CATEGORY_UPDATED'
  | 'GUEST_CATEGORY_DELETED'
  | 'GUEST_PREFERENCES_SAVED'
  | 'GUEST_MESSAGE_SENT'
  | 'GUEST_MESSAGE_INBOUND_RECEIVED'
  | 'GUEST_MESSAGE_DELIVERY_STATUS_UPDATED'
  | 'GUEST_CATALOG_ITEM_CREATED'
  | 'GUEST_CATALOG_ITEM_UPDATED'
  | 'GUEST_CATALOG_ITEM_DELETED'
  | 'GUEST_CATALOG_ITEM_TOGGLED';

/** Every kind of record an action can touch; mirrors the backend's `AuditEntityType` enum. */
export type AuditEntityType =
  | 'AUTH'
  | 'TENANT'
  | 'USER'
  | 'PROPERTY'
  | 'UNIT'
  | 'INCIDENT_REPORT'
  | 'RESERVATION'
  | 'SHIFT'
  | 'SUPPLIER'
  | 'EXPERIENCE'
  | 'EXPERIENCE_PURCHASE'
  | 'CART'
  | 'UNIT_RATING'
  | 'GUEST_NOTE'
  | 'GUEST'
  | 'GUEST_EMAIL'
  | 'GUEST_CATALOG_ITEM'
  | 'GUEST_CATEGORY';

export interface AuditLogEntry {
  id: string;
  userId: string;
  userEmail: string;
  /** The actor's current name, when the API could resolve it. */
  userName?: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId?: string;
  /** The record's current name; absent when it was removed for good or has no name. */
  entityName?: string;
  metadata?: Record<string, unknown>;
  /** The fields an update changed, as they were before it. */
  previousValue?: Record<string, unknown>;
  /** The same fields after the update. */
  newValue?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: string;
}

export interface AuditLogFilters {
  page?: number;
  limit?: number;
  userId?: string;
  action?: AuditAction;
  /** Any of these types; empty or absent means every type. */
  entityTypes?: readonly AuditEntityType[];
  dateFrom?: string;
  dateTo?: string;
  /** Free text the API matches against the actor and the record's name, across the whole log. */
  search?: string;
}

export interface AuditLogResponse {
  items: AuditLogEntry[];
  total: number;
  page: number;
  limit: number;
}
