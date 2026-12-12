export interface CreateTenantGuestIdentity {
  documentType?: string;
  documentNumber: string;
}

export interface CreateTenantGuestRequest {
  fullName: string;
  primaryEmail: string;
  identity: CreateTenantGuestIdentity | null;
  phone?: string;
  firstName: string;
  lastName: string;
  tags: never[];
  preferences: never[];
}

export interface CreateTenantGuestResponse {
  guestId: string;
  fullName: string;
  primaryEmail: string;
}

export interface TenantGuest {
  id: string;
  fullName?: string;
  name?: string;
  primaryEmail?: string;
  email?: string;
  idNumber?: string;
  phone?: string;
}

export interface GetTenantGuestsResponse {
  data: TenantGuest[];
}

export interface FindTenantGuestByIdNumberParams {
  idNumber: string;
}
