import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { CrmRepository } from '@/domain/tenant/crm/crm.repository';

/** Deletes a guest category; the API also removes it from every guest. */
@Injectable({ providedIn: 'root' })
export class DeleteGuestCategoryUseCase {
  private readonly crmRepository = inject(CrmRepository);

  execute(id: string): Observable<void> {
    return this.crmRepository.deleteGuestCategory(id);
  }
}
