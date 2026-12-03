import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { bootstrapStar, bootstrapStarFill } from '@ng-icons/bootstrap-icons';

import { CrmGuestRating } from '@/domain/tenant/crm/crm-guest.model';
import { ButtonComponent } from '@/presentation/shared/components/button/button';
import {
  SOURCE_META,
  dayOf,
  daysBetween,
  formatMoney,
  formatShortDate,
  nightsOf,
  today,
} from '@/presentation/tenant/features/crm/guest-stays';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';

interface Bar {
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  label: string;
  value: string;
  tip: string;
}

interface Tile {
  label: string;
  value: string;
  sub: string;
}

/** Trends only make sense from the second stay on. */
const MIN_STAYS_FOR_TRENDS = 2;
const STARS = 5;
const MONTHS_SHOWN = 12;
/* placeholders while loading, in each chart's and list's own count */
const SPEND_SKELETON_BARS = 8;
const LEGEND_SKELETON_ROWS = 2;
const TILE_SKELETONS = 4;
const REVIEW_SKELETONS = 3;
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/* SVG geometry: spend chart 560x170, nights chart 536x112 */
const SPEND = { width: 560, base: 150, max: 120, labelY: 166, barMax: 36 };
const NIGHTS = { slot: 44, barWidth: 32, base: 88, max: 66, labelY: 108 };

const MONTH_ES: Record<string, string> = {
  Jan: 'ene', Feb: 'feb', Mar: 'mar', Apr: 'abr', May: 'may', Jun: 'jun',
  Jul: 'jul', Aug: 'ago', Sep: 'sep', Oct: 'oct', Nov: 'nov', Dec: 'dic',
};
const MONTH_SHORT = new Intl.DateTimeFormat('es-CO', { month: 'short' });

const average = (values: readonly number[]): number =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
const decimal = (n: number): string => n.toFixed(1).replace('.', ',');

/** Estadísticas: spend, channels, booking habits, nights per month and the reviews the guest wrote. */
@Component({
  selector: 'app-stats-tab',
  standalone: true,
  imports: [NgIcon, ButtonComponent],
  providers: [provideIcons({ bootstrapStar, bootstrapStarFill })],
  templateUrl: './stats-tab.html',
  styleUrls: ['../../../../styles/crm-ui.css', './stats-tab.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatsTabComponent {
  readonly state = inject(GuestProfileStateService);
  readonly spendGeo = SPEND;
  readonly nightsGeo = NIGHTS;

  readonly spendSkeleton = range(SPEND_SKELETON_BARS);
  readonly legendSkeleton = range(LEGEND_SKELETON_ROWS);
  readonly tileSkeleton = range(TILE_SKELETONS);
  readonly nightsSkeleton = range(MONTHS_SHOWN);
  readonly reviewSkeleton = range(REVIEW_SKELETONS);

  readonly hasTrends = computed(() => this.state.stays().length >= MIN_STAYS_FOR_TRENDS);
  /** While the stays load the trend cards hold their place in skeleton; after, only from the second stay on. */
  readonly showTrends = computed(() => this.state.isBookingsLoading() || this.hasTrends());

  readonly spendBars = computed<Bar[]>(() => {
    const months = this.state.stats()?.monthlySpending ?? [];
    const max = Math.max(1, ...months.map((m) => m.totalSpend));
    const slot = SPEND.width / Math.max(1, months.length);
    const width = Math.min(SPEND.barMax, slot * 0.6);
    return months.map((m, i) => {
      const height = (m.totalSpend / max) * SPEND.max;
      const [abbr, year] = m.label.split(' ');
      const label = MONTH_ES[abbr] ?? abbr;
      return {
        x: i * slot + (slot - width) / 2,
        y: SPEND.base - height,
        width,
        height,
        cx: i * slot + slot / 2,
        label,
        value: formatMoney(m.totalSpend),
        tip: `${label} ${year ?? ''}: ${formatMoney(m.totalSpend)}`,
      };
    });
  });

  readonly spendAverage = computed(() => {
    const months = this.state.stats()?.monthlySpending ?? [];
    const avg = average(months.map((m) => m.totalSpend));
    const max = Math.max(1, ...months.map((m) => m.totalSpend));
    return { y: SPEND.base - (avg / max) * SPEND.max, value: formatMoney(avg) };
  });

  readonly channels = computed(() =>
    (this.state.stats()?.bookingOrigins.sources ?? [])
      .filter((s) => s.count > 0)
      .map((s) => ({
        ...SOURCE_META[s.source],
        count: `${s.count} ${s.count === 1 ? 'reserva' : 'reservas'}`,
        pct: `${Math.round(s.percentage)} %`,
        weight: s.count,
      })),
  );

  readonly habits = computed<Tile[]>(() => {
    const all = this.state.bookings();
    const stays = this.state.stays();
    const leads = stays.map((s) => Math.max(0, daysBetween(dayOf(s.createdAt), dayOf(s.checkIn))));
    const lengths = stays.map(nightsOf);
    const cancels = all.filter((b) => b.status === 'CANCELLED').length;
    const noShows = all.filter((b) => b.status === 'NO_SHOW').length;
    return [
      {
        label: 'Anticipación media',
        value: `${Math.round(average(leads))} días`,
        sub: leads.length ? `Reserva con ${Math.min(...leads)} a ${Math.max(...leads)} días` : '',
      },
      {
        label: 'Duración media',
        value: `${decimal(average(lengths))} noches`,
        sub: lengths.length ? `Más larga: ${Math.max(...lengths)} noches` : '',
      },
      { label: 'Cancelaciones', value: String(cancels), sub: cancels ? `De ${all.length} reservas` : 'Nunca ha cancelado' },
      { label: 'No-shows', value: String(noShows), sub: noShows ? `De ${all.length} reservas` : 'Siempre llegó' },
    ];
  });

  /** Nights per month over the last twelve months, counted on the check-in month. */
  readonly nightBars = computed<Bar[]>(() => {
    const on = today();
    const months = Array.from({ length: MONTHS_SHOWN }, (_, i) => new Date(on.getFullYear(), on.getMonth() - (MONTHS_SHOWN - 1 - i), 1));
    const counts = months.map((month) =>
      this.state
        .stays()
        .filter((s) => {
          const d = dayOf(s.checkIn);
          return d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth();
        })
        .reduce((sum, s) => sum + nightsOf(s), 0),
    );
    const max = Math.max(1, ...counts);
    return months.map((month, i) => {
      const height = (counts[i] / max) * NIGHTS.max;
      const label = MONTH_SHORT.format(month).replace('.', '');
      return {
        x: i * NIGHTS.slot,
        y: NIGHTS.base - height,
        width: NIGHTS.barWidth,
        height,
        cx: i * NIGHTS.slot + NIGHTS.barWidth / 2,
        label,
        value: counts[i] ? String(counts[i]) : '',
        tip: `${label}: ${counts[i]} ${counts[i] === 1 ? 'noche' : 'noches'}`,
      };
    });
  });

  readonly nightsSub = computed(() => {
    const total = this.nightBars().reduce((sum, b) => sum + Number(b.value || 0), 0);
    return `${total} ${total === 1 ? 'noche' : 'noches'} en los últimos 12 meses`;
  });

  stars(rate: number): boolean[] {
    return Array.from({ length: STARS }, (_, i) => i < Math.round(rate));
  }

  ratingDate(rating: CrmGuestRating): string {
    return formatShortDate(rating.createdAt);
  }

  ratingAverage(): string {
    return (this.state.ratingsAverage() ?? 0).toFixed(1).replace('.', ',');
  }
}
