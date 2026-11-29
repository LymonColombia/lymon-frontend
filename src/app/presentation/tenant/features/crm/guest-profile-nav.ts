import { Params } from '@angular/router';

import { CrmGuest } from '@/domain/tenant/crm/crm-guest.model';

/** What the guest list hands the profile through router state when it opens one. */
export interface GuestProfileNavState {
  /** The guest the list already has, so the profile does not fetch every guest again. */
  guest?: CrmGuest;
  /** The list's filters, for the profile's back link. */
  listQuery?: Params;
}
