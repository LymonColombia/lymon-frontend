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
  range,
  starsOf,
  nightsOf,
  today,
} from '@/presentation/tenant/features/crm/guest-stays';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';
import {
  MonthBar,
  MonthBarsComponent,
  MonthBarsReference,
} from '@/presentation/tenant/features/crm/pages/guest-profile/components/stats-tab/components/month-bars/month-bars';

interface Tile {
  label: string;
  value: string;
  /** A short unit or reference set lighter beside the value ("de 14"). */
  of?: string;
  sub: string;
}

/** Trends only make sense from the second stay on. */
const MIN_STAYS_FOR_TRENDS = 2;
const MONTHS_SHOWN = 12;
/* placeholders while loading, in each chart's and list's own count */
const SPEND_SKELETON_BARS = 8;
const LEGEND_SKELETON_ROWS = 2;
const TILE_SKELETONS = 3;
const REVIEW_SKELETONS = 3;

/** Manual bookings read apart from direct ones, as in the reports. */
const MANUAL_CHANNEL_CLASS = 'mn';

const MONTH_SHORT = new Intl.DateTimeFormat('es-CO', { month: 'short' });
const MONTH_LONG = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric' });
const MONEY_COMPACT = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
/** es-CO says "sept"; the API's spend labels say "Sep". */
const monthLabel = (month: Date): string => MONTH_SHORT.format(month).replace('.', '').replace('sept', 'sep');

const average = (values: readonly number[]): number =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
const decimal = (n: number): string => n.toFixed(1).replace('.', ',');
const nightsText = (n: number): string => `${n} ${n === 1 ? 'noche' : 'noches'}`;

/** Estadísticas: one card on how the guest behaves (habits, nights, spend, channels, outcomes), then the reviews they wrote. */
@Component({
  selector: 'app-stats-tab',
  standalone: true,
  imports: [NgIcon, ButtonComponent, MonthBarsComponent],
  providers: [provideIcons({ bootstrapStar, bootstrapStarFill })],
  templateUrl: './stats-tab.html',
  styleUrls: ['../../../../styles/crm-ui.css', './stats-tab.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatsTabComponent {
  readonly state = inject(GuestProfileStateService);
  readonly compactMoney = (value: number): string => MONEY_COMPACT.format(value);

  readonly spendSkeleton = range(SPEND_SKELETON_BARS);
  readonly legendSkeleton = range(LEGEND_SKELETON_ROWS);
  readonly tileSkeleton = range(TILE_SKELETONS);
  readonly nightsSkeleton = range(MONTHS_SHOWN);
  readonly reviewSkeleton = range(REVIEW_SKELETONS);

  readonly hasTrends = computed(() => this.state.stays().length >= MIN_STAYS_FOR_TRENDS);
  /** While the stays load the trend cards hold their place in skeleton; after, only from the second stay on. */
  readonly showTrends = computed(() => this.state.isBookingsLoading() || this.hasTrends());

  /** What the guest paid in each month the API reports. */
  readonly spendBars = computed<MonthBar[]>(() =>
    (this.state.stats()?.monthlySpending ?? []).map((m) => {
      const month = new Date(m.year, m.month - 1, 1);
      return { label: monthLabel(month), name: MONTH_LONG.format(month), value: m.totalSpend, text: formatMoney(m.totalSpend) };
    }),
  );

  readonly spendAverage = computed<MonthBarsReference>(() => {
    const avg = average(this.spendBars().map((m) => m.value));
    return { name: 'Promedio', value: avg, text: formatMoney(avg) };
  });

  readonly channels = computed(() =>
    (this.state.stats()?.bookingOrigins.sources ?? [])
      .filter((s) => s.count > 0)
      .map((s) => ({
        ...SOURCE_META[s.source],
        cls: s.source === 'MANUAL' ? MANUAL_CHANNEL_CLASS : SOURCE_META[s.source].cls,
        count: `${s.count} ${s.count === 1 ? 'reserva' : 'reservas'}`,
        pct: `${Math.round(s.percentage)} %`,
        weight: s.count,
      })),
  );

  /** How the guest books: what a night costs them, how far ahead they book, how long they stay. */
  readonly habits = computed<Tile[]>(() => {
    const stays = this.state.stays();
    const on = today();
    const done = stays.filter((s) => dayOf(s.checkOut) <= on);
    const paid = done.reduce((sum, s) => sum + s.totalAmount, 0);
    const paidNights = done.reduce((sum, s) => sum + nightsOf(s), 0);
    const leads = stays.map((s) => Math.max(0, daysBetween(dayOf(s.createdAt), dayOf(s.checkIn))));
    const lengths = stays.map(nightsOf);
    return [
      {
        label: 'Tarifa media',
        value: paidNights ? formatMoney(paid / paidNights) : 'Sin datos',
        sub: 'Por noche, en estadías terminadas',
      },
      {
        label: 'Anticipación',
        value: `${Math.round(average(leads))} días`,
        sub: leads.length ? `Entre ${Math.min(...leads)} y ${Math.max(...leads)} días` : '',
      },
      {
        label: 'Duración media',
        value: `${decimal(average(lengths))} noches`,
        sub: lengths.length ? `La más larga, ${Math.max(...lengths)} noches` : '',
      },
    ];
  });

  /** How the bookings turned out, and what the guest thought of their stays. */
  readonly outcomes = computed<Tile[]>(() => {
    const all = this.state.bookings();
    const cancels = all.filter((b) => b.status === 'CANCELLED').length;
    const noShows = all.filter((b) => b.status === 'NO_SHOW').length;
    const of = all.length ? `de ${all.length}` : '';
    const rated = this.state.ratings().length > 0 && this.state.ratingsAverage() !== null;
    return [
      { label: 'Cancelaciones', value: String(cancels), of: cancels ? of : '', sub: cancels ? '' : 'Nunca ha cancelado' },
      { label: 'No-shows', value: String(noShows), of: noShows ? of : '', sub: noShows ? '' : 'Siempre llegó' },
      { label: 'Valoración media', value: rated ? this.ratingAverage() : 'Sin reseñas', of: rated ? 'de 5' : '', sub: '' },
    ];
  });

  /** Nights per month over the last twelve months, counted on the check-in month. */
  readonly nightBars = computed<MonthBar[]>(() => {
    const on = today();
    const months = Array.from({ length: MONTHS_SHOWN }, (_, i) => new Date(on.getFullYear(), on.getMonth() - (MONTHS_SHOWN - 1 - i), 1));
    return months.map((month) => {
      const nights = this.state
        .stays()
        .filter((s) => {
          const d = dayOf(s.checkIn);
          return d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth();
        })
        .reduce((sum, s) => sum + nightsOf(s), 0);
      return { label: monthLabel(month), name: MONTH_LONG.format(month), value: nights, text: nightsText(nights) };
    });
  });

  readonly nightsSub = computed(() => {
    const total = this.nightBars().reduce((sum, b) => sum + b.value, 0);
    return nightsText(total);
  });

  stars(rate: number): boolean[] {
    return starsOf(rate);
  }

  ratingDate(rating: CrmGuestRating): string {
    return formatShortDate(rating.createdAt);
  }

  ratingAverage(): string {
    return decimal(this.state.ratingsAverage() ?? 0);
  }
}
