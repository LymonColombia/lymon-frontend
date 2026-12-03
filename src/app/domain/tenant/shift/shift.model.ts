export interface CreateShiftDto {
  name: string;
  staffMemberIds?: string[];
  propertyId: string;
  startDate: string;
  /** Leave out for a shift with no end. */
  endDate?: string;
  startHour: string;
  endHour: string;
  /** Days the shift repeats on (0 = Sunday … 6 = Saturday); every day when omitted. */
  weekdays?: number[];
  notes?: string;
}

export interface ShiftResponse {
  id?: string;
  name: string;
  staffMemberIds: string[];
  propertyId: string;
  startDate: string;
  /** Null when the shift has no end. */
  endDate: string | null;
  startHour: string;
  endHour: string;
  /** Days the shift repeats on (0 = Sunday … 6 = Saturday); every day when null. */
  weekdays?: number[] | null;
  notes?: string;
  createdAt?: string;
}
export interface UpdateShiftDto {
  name?: string;
  propertyId?: string;
  startDate?: string;
  endDate?: string;
  startHour?: string;
  endHour?: string;
  notes?: string;
}
