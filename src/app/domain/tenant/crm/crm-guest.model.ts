export type CrmGuestStatus = 'active' | 'inactive' | 'blocked' | 'archived';
export type CrmGuestSortBy = 'createdAt' | 'fullName' | 'status';
export type CrmGuestSortDirection = 'asc' | 'desc';

export interface GetCrmGuestsParams {
  sortBy?: CrmGuestSortBy;
  sortDirection?: CrmGuestSortDirection;
  /** Only guests who stayed at this property. */
  propertyId?: string;
}
export type CrmGuestBookingStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'CHECKED_IN'
  | 'CHECKED_OUT'
  | 'CANCELLED'
  | 'NO_SHOW';
export type CrmGuestBookingSource = 'MANUAL' | 'DIRECT' | 'AIRBNB' | 'BOOKING' | 'VRBO';
export type CrmGuestNoteCategory = 'preference' | 'behavior' | 'incident' | 'general';
export type CrmGuestNoteStatus = 'pinned' | 'not_pinned';

export interface CrmGuest {
  id?: string;
  name: string;
  email: string;
  phone: string;
  status: CrmGuestStatus;
  tags?: string[];
  /** The bookings they stayed in, when the list sends them along; absent on an API without them. */
  bookings?: CrmGuestBooking[];
}

export interface GetCrmGuestsResponse {
  data: CrmGuest[];
}

export interface CrmGuestBooking {
  id: string;
  propertyId: string;
  propertyName: string;
  unitId: string;
  unitName: string;
  checkIn: string;
  checkOut: string;
  status: CrmGuestBookingStatus;
  totalAmount: number;
  source: CrmGuestBookingSource;
  createdAt: string;
}

export interface GetCrmGuestBookingsResponse {
  data: CrmGuestBooking[];
}

export interface CreateCrmGuestNoteRequest {
  note: string;
  type: CrmGuestNoteCategory;
  status: CrmGuestNoteStatus;
}

export interface UpdateCrmGuestNoteRequest {
  note: string;
  type: CrmGuestNoteCategory;
}

export interface UpdateCrmGuestTagsRequest {
  tags: string[];
}

export interface CrmGuestNote {
  id: string;
  note: string;
  type: CrmGuestNoteCategory;
  status: CrmGuestNoteStatus;
  createdAt: string;
  /** Id of the user who wrote the note; the view resolves it to a name. */
  createdById: string;
}

export interface GetCrmGuestNotesResponse {
  data: CrmGuestNote[];
}

export type CrmGuestMessageTemplateId = 'GUEST_WELCOME' | 'guest-message';

export interface CrmGuestMessageAttachment {
  url: string;
  name: string;
  type: string;
}

export interface SendCrmGuestMessageRequest {
  subject: string;
  body: string;
  templateId: CrmGuestMessageTemplateId;
  attachments: CrmGuestMessageAttachment[];
}

export interface CrmGuestEmail {
  id: string;
  subject: string;
  status: string;
  sentById: string;
  createdAt: string;
}

export interface GetCrmGuestEmailsResponse {
  data: CrmGuestEmail[];
}

export interface CrmGuestRating {
  id: string;
  unitId: string;
  unitName: string;
  rate: number;
  message: string;
  createdAt: string;
}

export interface GetCrmGuestRatingsParams {
  page?: number;
  limit?: number;
}

export interface GetCrmGuestRatingsResponse {
  data: {
    items: CrmGuestRating[];
    averageRating: number;
    pagination: {
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    };
  };
}

export interface CrmGuestBookingOrigin {
  source: CrmGuestBookingSource;
  count: number;
  percentage: number;
}

export interface CrmGuestMonthlySpend {
  year: number;
  month: number;
  label: string;
  totalSpend: number;
}

export interface CrmGuestStats {
  monthlySpending: CrmGuestMonthlySpend[];
  bookingOrigins: {
    total: number;
    sources: CrmGuestBookingOrigin[];
  };
}

export interface GetCrmGuestStatsResponse {
  data: CrmGuestStats;
}

/** A type of guest the tenant defines; the biggest discount among a guest's categories applies to new reservations. */
export interface GuestCategory {
  id: string;
  name: string;
  /** Whole percent, 1-100. */
  discountPercent: number;
}

export interface SaveGuestCategoryRequest {
  name: string;
  discountPercent: number;
}
