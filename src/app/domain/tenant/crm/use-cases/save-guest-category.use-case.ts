import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { CrmRepository } from '@/domain/tenant/crm/crm.repository';
import { GuestCategory, SaveGuestCategoryRequest } from '@/domain/tenant/crm/crm-guest.model';

/** Creates a guest category, or edits it when an id is given. */
@Injectable({ providedIn: 'root' })
export class SaveGuestCategoryUseCase {
  private readonly crmRepository = inject(CrmRepository);

  execute(data: SaveGuestCategoryRequest, id?: string): Observable<GuestCategory> {
    return this.crmRepository.saveGuestCategory({ name: data.name.trim(), discountPercent: data.discountPercent }, id);
  }
}
