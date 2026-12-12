import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { bootstrapChevronRight, bootstrapPlusLg } from '@ng-icons/bootstrap-icons';

import { CrmGuestBooking } from '@/domain/tenant/crm/crm-guest.model';
import {
  BOOKING_STATUS_META,
  SOURCE_META,
  StayStatusTone,
  currentStay,
  dayOf,
  daysBetween,
  formatMoney,
  formatShortDate,
  formatStayRange,
  lastStartedStay,
  nextStay,
  nightsOf,
  range,
  today,
} from '@/presentation/tenant/features/crm/guest-stays';
import { eventWhen } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-activity';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';
import { ActivityNodeComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/activity-node/activity-node';
import { NoteRowComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/note-row/note-row';
import { NoteSkeletonComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/note-skeleton/note-skeleton';

type FocusKind = 'current' | 'next' | 'last';

interface FocusStay {
  kind: FocusKind;
  title: string;
  stay: CrmGuestBooking;
  /** The state word beside the title. */
  word: { label: string; tone: StayStatusTone };
  /** How far through the stay today is, 0 to 1; only a stay in progress has one. */
  progress: number | null;
}

/** Notes worth knowing before the guest arrives. */
const KEY_NOTE_LIMIT = 4;
const RECENT_LIMIT = 3;
const SHORT_CODE_LENGTH = 8;
const SKELETON_NOTES = range(2);
const SKELETON_EVENTS = range(3);
const MONTH = new Intl.DateTimeFormat('es-CO', { month: 'short' });

/** Resumen: the stay that matters now, what to keep in mind, the next stay and the latest activity. */
@Component({
  selector: 'app-summary-tab',
  standalone: true,
  imports: [NgIcon, NoteRowComponent, NoteSkeletonComponent, ActivityNodeComponent],
  providers: [provideIcons({ bootstrapChevronRight, bootstrapPlusLg })],
  templateUrl: './summary-tab.html',
  styleUrls: ['../../../../styles/crm-ui.css', './summary-tab.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SummaryTabComponent {
  readonly state = inject(GuestProfileStateService);
  readonly showStays = output<void>();
  readonly showActivity = output<void>();
  readonly addNote = output<void>();
  readonly skeletonNotes = SKELETON_NOTES;
  readonly skeletonEvents = SKELETON_EVENTS;

  /** The stay in progress, else the next one, else the last one. */
  readonly focus = computed<FocusStay | null>(() => {
    const stays = this.state.stays();
    const on = today();
    const now = currentStay(stays, on);
    if (now) {
      const nights = Math.max(1, nightsOf(now));
      const progress = Math.min(1, Math.max(0, daysBetween(dayOf(now.checkIn), on) / nights));
      return { kind: 'current', title: 'Estadía actual', stay: now, word: { label: 'En curso', tone: 'ok' }, progress };
    }
    const next = nextStay(stays, on);
    if (next) return { kind: 'next', title: 'Próxima estadía', stay: next, word: BOOKING_STATUS_META[next.status], progress: null };
    const last = lastStartedStay(stays, on);
    return last
      ? { kind: 'last', title: 'Última estadía', stay: last, word: BOOKING_STATUS_META[last.status], progress: null }
      : null;
  });

  /** Shown under the current stay, so staff see both what is happening and what comes next. */
  readonly upcoming = computed(() => (this.focus()?.kind === 'current' ? nextStay(this.state.stays()) : null));

  readonly keyNotes = computed(() => {
    const notes = this.state.notes();
    const pinned = notes.filter((n) => n.status === 'pinned');
    const flagged = notes.filter((n) => n.status !== 'pinned' && (n.type === 'preference' || n.type === 'incident'));
    return [...pinned, ...flagged].slice(0, KEY_NOTE_LIMIT);
  });

  readonly recent = computed(() => this.state.activity().slice(0, RECENT_LIMIT));

  date(iso: string): string {
    return formatShortDate(iso);
  }

  nights(stay: CrmGuestBooking): string {
    const n = nightsOf(stay);
    return `${n} ${n === 1 ? 'noche' : 'noches'}`;
  }

  code(stay: CrmGuestBooking): string {
    return stay.id.slice(0, SHORT_CODE_LENGTH).toUpperCase();
  }

  money(amount: number): string {
    return formatMoney(amount);
  }

  source(stay: CrmGuestBooking): string {
    return SOURCE_META[stay.source]?.label ?? stay.source;
  }

  range(stay: CrmGuestBooking): string {
    return formatStayRange(stay);
  }

  status(stay: CrmGuestBooking) {
    return BOOKING_STATUS_META[stay.status];
  }

  month(stay: CrmGuestBooking): string {
    return MONTH.format(dayOf(stay.checkIn)).replace('.', '');
  }

  day(stay: CrmGuestBooking): number {
    return dayOf(stay.checkIn).getDate();
  }

  readonly when = eventWhen;
}
