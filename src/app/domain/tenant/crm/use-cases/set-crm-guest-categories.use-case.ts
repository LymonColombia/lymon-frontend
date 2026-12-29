import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { CrmRepository } from '@/domain/tenant/crm/crm.repository';
import { GuestCategory } from '@/domain/tenant/crm/crm-guest.model';

/** Replaces a guest's categories. */
@Injectable({ providedIn: 'root' })
export class SetCrmGuestCategoriesUseCase {
  private readonly crmRepository = inject(CrmRepository);

  execute(guestId: string, categoryIds: string[]): Observable<GuestCategory[]> {
    return this.crmRepository.setGuestCategories(guestId, categoryIds);
  }
}
