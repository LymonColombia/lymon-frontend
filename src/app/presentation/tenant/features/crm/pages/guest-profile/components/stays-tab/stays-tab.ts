import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { CrmGuestBooking } from '@/domain/tenant/crm/crm-guest.model';
import {
  BOOKING_STATUS_META,
  SOURCE_META,
  currentStay,
  dayOf,
  formatDateTime,
  formatMoney,
  formatStayRange,
  nextStay,
  nightsOf,
  stayPlace,
  today,
} from '@/presentation/tenant/features/crm/guest-stays';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';

const SHORT_CODE_LENGTH = 8;

/** Estadías: every booking of the guest, the newest check-in first, cancelled ones included. */
@Component({
  selector: 'app-stays-tab',
  standalone: true,
  templateUrl: './stays-tab.html',
  styleUrls: ['../../../../styles/crm-ui.css', './stays-tab.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaysTabComponent {
  readonly state = inject(GuestProfileStateService);

  readonly rows = computed(() => {
    const on = today();
    const now = currentStay(this.state.bookings(), on);
    const next = nextStay(this.state.bookings(), on);
    return [...this.state.bookings()]
      .sort((a, b) => dayOf(b.checkIn).getTime() - dayOf(a.checkIn).getTime())
      .map((b) => ({
        booking: b,
        place: stayPlace(b),
        dates: formatStayRange(b),
        nights: nightsOf(b),
        code: b.id.slice(0, SHORT_CODE_LENGTH).toUpperCase(),
        source: SOURCE_META[b.source],
        status: BOOKING_STATUS_META[b.status],
        when: this.whenLabel(b, now, next),
        total: formatMoney(b.totalAmount),
        booked: formatDateTime(b.createdAt),
      }));
  });

  private whenLabel(b: CrmGuestBooking, now: CrmGuestBooking | null, next: CrmGuestBooking | null): string {
    if (b.id === now?.id) return 'Ahora';
    if (b.id === next?.id) return 'Próxima';
    return '';
  }
}
