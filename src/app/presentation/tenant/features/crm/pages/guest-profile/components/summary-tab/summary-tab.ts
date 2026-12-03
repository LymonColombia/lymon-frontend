import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';

import { CrmGuestBooking } from '@/domain/tenant/crm/crm-guest.model';
import {
  BOOKING_STATUS_META,
  SOURCE_META,
  currentStay,
  dayOf,
  formatMoney,
  formatShortDate,
  lastStartedStay,
  nextStay,
  nightsOf,
  stayPlace,
  today,
} from '@/presentation/tenant/features/crm/guest-stays';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';
import { NoteRowComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/note-row/note-row';
import { NoteSkeletonComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/note-skeleton/note-skeleton';

interface Metric {
  label: string;
  value: string;
  sub: string;
}

function incidentsLine(count: number): string {
  if (count === 0) return 'Sin incidentes';
  return `${count} ${count === 1 ? 'incidente' : 'incidentes'}`;
}

/** Notes worth knowing before the guest arrives. */
const KEY_NOTE_LIMIT = 4;
const SHORT_CODE_LENGTH = 8;
const NO_DATA = 'Sin datos';
/* placeholders while loading: the tiles, the stay's four detail rows, two notes */
const SKELETON_TILES = [0, 1, 2, 3];
const SKELETON_ROWS = [0, 1, 2, 3];
const SKELETON_NOTES = [0, 1];

function mostFrequent<T extends string>(values: readonly T[]): T | null {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: T | null = null;
  for (const [value, count] of counts) if (best === null || count > (counts.get(best) ?? 0)) best = value;
  return best;
}

/** Resumen: the rest of the numbers, the stay that matters now and the notes worth knowing. */
@Component({
  selector: 'app-summary-tab',
  standalone: true,
  imports: [NoteRowComponent, NoteSkeletonComponent],
  templateUrl: './summary-tab.html',
  styleUrls: ['../../../../styles/crm-ui.css', './summary-tab.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SummaryTabComponent {
  readonly state = inject(GuestProfileStateService);
  readonly showNotes = output<void>();
  readonly skeletonTiles = SKELETON_TILES;
  readonly skeletonRows = SKELETON_ROWS;
  readonly skeletonNotes = SKELETON_NOTES;

  readonly metrics = computed<Metric[]>(() => {
    const stays = this.state.stays();
    const on = today();
    const done = stays.filter((s) => dayOf(s.checkOut) <= on);
    const paid = done.reduce((sum, s) => sum + s.totalAmount, 0);
    const nights = done.reduce((sum, s) => sum + nightsOf(s), 0);
    const source = mostFrequent(stays.map((s) => s.source));
    const first = stays.at(-1);
    const favourite = mostFrequent(stays.map((s) => s.propertyName).filter(Boolean));
    const notes = this.state.notes();
    const incidents = notes.filter((n) => n.type === 'incident').length;

    const metrics: Metric[] = [
      { label: 'Por noche', value: nights ? formatMoney(paid / nights) : NO_DATA, sub: 'Tarifa promedio pagada' },
      { label: 'Canal habitual', value: source ? SOURCE_META[source].label : NO_DATA, sub: '' },
      { label: 'Primera visita', value: first ? formatShortDate(first.checkIn) : NO_DATA, sub: first?.propertyName ?? '' },
    ];
    if (favourite && new Set(stays.map((s) => s.propertyId)).size > 1) {
      const times = stays.filter((s) => s.propertyName === favourite).length;
      metrics.push({ label: 'Propiedad favorita', value: favourite, sub: `${times} de ${stays.length} estadías` });
    }
    metrics.push({
      label: 'Notas',
      value: String(notes.length),
      sub: incidentsLine(incidents),
    });
    return metrics;
  });

  /** The stay in progress, else the next one, else the last one. */
  readonly focusStay = computed(() => {
    const stays = this.state.stays();
    const on = today();
    const now = currentStay(stays, on);
    if (now) return { title: 'Estadía actual', stay: now };
    const next = nextStay(stays, on);
    if (next) return { title: 'Próxima estadía', stay: next };
    const last = lastStartedStay(stays, on);
    return last ? { title: 'Última estadía', stay: last } : null;
  });

  readonly keyNotes = computed(() => {
    const notes = this.state.notes();
    const pinned = notes.filter((n) => n.status === 'pinned');
    const flagged = notes.filter((n) => n.status !== 'pinned' && (n.type === 'preference' || n.type === 'incident'));
    return [...pinned, ...flagged].slice(0, KEY_NOTE_LIMIT);
  });

  source(stay: CrmGuestBooking) {
    return SOURCE_META[stay.source];
  }

  bookingStatus(stay: CrmGuestBooking) {
    return BOOKING_STATUS_META[stay.status];
  }

  place(stay: CrmGuestBooking): string {
    return stayPlace(stay);
  }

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
}
