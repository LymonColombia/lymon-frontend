import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { RoleAssignment } from '@/domain/tenant/staff/staff.model';
import { StaffRepository } from '@/domain/tenant/staff/staff.repository';

/** Gives a person this role instead of the ones they had. */
@Injectable({ providedIn: 'root' })
export class SetStaffRoleUseCase {
  private readonly staffRepository = inject(StaffRepository);

  execute(id: string, assignment: RoleAssignment): Observable<unknown> {
    return this.staffRepository.setRoles(id, [assignment]);
  }
}
