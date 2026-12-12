import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { TenantGuestRepository } from '@/domain/tenant/tenant-guest/tenant-guest.repository';
import { CreateTenantGuestResponse } from '@/domain/tenant/tenant-guest/tenant-guest.model';

export interface CreateTenantGuestInput {
  fullName: string;
  primaryEmail: string;
  idNumber?: string;
  /** CC, CE, PA or TI. Only sent along with a document number. */
  documentType?: string;
  phone?: string;
}

@Injectable({ providedIn: 'root' })
export class CreateTenantGuestUseCase {
  private readonly tenantGuestRepository = inject(TenantGuestRepository);

  execute(input: CreateTenantGuestInput): Observable<CreateTenantGuestResponse> {
    const documentNumber = input.idNumber?.trim();
    const documentType = input.documentType?.trim();
    const phone = input.phone?.trim();

    return this.tenantGuestRepository.createGuest({
      fullName: input.fullName,
      primaryEmail: input.primaryEmail,
      identity: documentNumber
        ? { ...(documentType ? { documentType } : {}), documentNumber }
        : null,
      ...(phone ? { phone } : {}),
      firstName: '',
      lastName: '',
      tags: [],
      preferences: [],
    });
  }
}
