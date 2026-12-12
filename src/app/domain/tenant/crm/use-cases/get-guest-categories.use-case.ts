import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { CrmRepository } from '@/domain/tenant/crm/crm.repository';
import { GuestCategory } from '@/domain/tenant/crm/crm-guest.model';

/** The tenant's guest categories, or only the given guest's. */
@Injectable({ providedIn: 'root' })
export class GetGuestCategoriesUseCase {
  private readonly crmRepository = inject(CrmRepository);

  execute(guestId?: string): Observable<GuestCategory[]> {
    return this.crmRepository.getGuestCategories(guestId);
  }
}
