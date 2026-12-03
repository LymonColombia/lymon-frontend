import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';

import { CrmGuestBooking } from '@/domain/tenant/crm/crm-guest.model';
import {
  BOOKING_STATUS_META,
  SOURCE_META,
  currentStay,
  dayOf,
  formatMoney,
  nextStay,
  nightsOf,
  today,
} from '@/presentation/tenant/features/crm/guest-stays';
import { SelectComponent, SelectOption, SelectValue } from '@/presentation/shared/components/select/select';
import { ButtonComponent } from '@/presentation/shared/components/button/button';
import { ShiftDatePickerComponent } from '@/presentation/tenant/components/shift-date-picker/shift-date-picker';
import { CrmPagerComponent } from '@/presentation/tenant/features/crm/components/pager/pager';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';
import {
  NO_STAY_FILTERS,
  StayFilters,
  matchesStayFilters,
  placeKey,
} from '@/presentation/tenant/features/crm/pages/guest-profile/components/stays-tab/stay-filters';

const SHORT_CODE_LENGTH = 8;
const SKELETON_ROWS = [0, 1, 2];
const SKELETON_FILTERS = [0, 1, 2, 3, 4];
const PAGE_SIZE = 10;
const MONTH_SHORT = new Intl.DateTimeFormat('es-CO', { month: 'short' });
const NO_PLACE = 'Propiedad no disponible';
/** First option of every filter: an empty value means the filter is off. */
const ALL_OPTION: SelectOption = { value: '', label: 'Todos' };

const monthOf = (date: Date): string => MONTH_SHORT.format(date).replace('.', '');
/** "26 dic", or "26 dic 2025" when the year has to be said. */
const shortDay = (date: Date, withYear: boolean): string => {
  const day = `${date.getDate()} ${monthOf(date)}`;
  return withYear ? `${day} ${date.getFullYear()}` : day;
};

interface StayRow {
  booking: CrmGuestBooking;
  cancelled: boolean;
  month: string;
  day: number;
  property: string;
  unit: string;
  dates: string;
  nights: string;
  code: string;
  channel: string;
  /** the channel's tone class, as the statuses have theirs */
  channelCls: string;
  status: (typeof BOOKING_STATUS_META)[keyof typeof BOOKING_STATUS_META];
  when: string;
  total: string;
  booked: string;
}

interface StayYear {
  year: number;
  summary: string;
  rows: StayRow[];
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

const byLabel = (a: SelectOption, b: SelectOption): number => a.label.localeCompare(b.label, 'es');

/**
 * Estadías: every booking of the guest on a timeline, grouped by check-in year, newest first, ten to a page,
 * filterable by place, status, channel and dates. Each stay leads with its arrival date; the one in progress
 * and the next one stand out; cancelled ones fade.
 */
@Component({
  selector: 'app-stays-tab',
  standalone: true,
  imports: [SelectComponent, ShiftDatePickerComponent, ButtonComponent, CrmPagerComponent],
  templateUrl: './stays-tab.html',
  styleUrls: ['../../../../styles/crm-ui.css', './stays-tab.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaysTabComponent {
  readonly state = inject(GuestProfileStateService);
  readonly skeletonRows = SKELETON_ROWS;
  readonly skeletonFilters = SKELETON_FILTERS;
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');

  readonly filters = signal<StayFilters>(NO_STAY_FILTERS);
  private readonly page = signal(0);

  readonly hasFilters = computed(() => Object.values(this.filters()).some(Boolean));

  readonly sorted = computed(() =>
    [...this.state.bookings()].sort((a, b) => dayOf(b.checkIn).getTime() - dayOf(a.checkIn).getTime()),
  );
  readonly filtered = computed(() => this.sorted().filter((b) => matchesStayFilters(b, this.filters())));

  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE_SIZE)));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount() - 1));
  readonly pageLine = computed(() => {
    const total = this.filtered().length;
    const start = this.currentPage() * PAGE_SIZE;
    return `${start + 1}–${Math.min(total, start + PAGE_SIZE)} de ${total}`;
  });

  /** The page's stays grouped by year; each year's tally counts the whole filtered year, not only this page. */
  readonly years = computed<StayYear[]>(() => {
    const on = today();
    const bookings = this.state.bookings();
    const now = currentStay(bookings, on);
    const next = nextStay(bookings, on);
    const yearOf = (b: CrmGuestBooking): number => dayOf(b.checkIn).getFullYear();
    const start = this.currentPage() * PAGE_SIZE;
    const years = new Map<number, StayRow[]>();
    for (const b of this.filtered().slice(start, start + PAGE_SIZE)) {
      years.set(yearOf(b), [...(years.get(yearOf(b)) ?? []), this.toRow(b, now, next)]);
    }
    return [...years].map(([year, rows]) => ({
      year,
      rows,
      summary: this.yearSummary(this.filtered().filter((b) => yearOf(b) === year)),
    }));
  });

  /* each filter offers only what this guest's stays have */
  readonly placeOptions = computed<SelectOption[]>(() => [
    ALL_OPTION,
    ...[...new Map(this.sorted().map((b) => [placeKey(b), b.propertyName || NO_PLACE])).entries()]
      .map(([value, label]) => ({ value, label }))
      .sort(byLabel),
  ]);
  readonly statusOptions = computed<SelectOption[]>(() => [
    ALL_OPTION,
    ...[...new Set(this.sorted().map((b) => b.status))]
      .map((value) => ({ value, label: BOOKING_STATUS_META[value].label }))
      .sort(byLabel),
  ]);
  readonly channelOptions = computed<SelectOption[]>(() => [
    ALL_OPTION,
    ...[...new Set(this.sorted().map((b) => b.source))]
      .map((value) => ({ value, label: SOURCE_META[value].label }))
      .sort(byLabel),
  ]);

  /** Any filter change starts again from the first page. */
  setFilter(key: keyof StayFilters, value: SelectValue): void {
    this.filters.update((f) => ({ ...f, [key]: String(value) }));
    this.page.set(0);
  }

  clearFilters(): void {
    this.filters.set(NO_STAY_FILTERS);
    this.page.set(0);
  }

  /** A new page starts at the top of the list, so the reader is not left at the bottom of the last one. */
  goToPage(page: number): void {
    this.page.set(page);
    const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.card()?.nativeElement.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }

  private toRow(b: CrmGuestBooking, now: CrmGuestBooking | null, next: CrmGuestBooking | null): StayRow {
    const arrival = dayOf(b.checkIn);
    const departure = dayOf(b.checkOut);
    const booked = new Date(b.createdAt);
    // the group's heading says the arrival year; a year is written only where it differs from it
    const crossesYear = departure.getFullYear() !== arrival.getFullYear();
    return {
      booking: b,
      cancelled: b.status === 'CANCELLED',
      month: monthOf(arrival),
      day: arrival.getDate(),
      property: b.propertyName || (b.unitName ? '' : NO_PLACE),
      unit: b.unitName,
      dates: `${shortDay(arrival, false)} – ${shortDay(departure, crossesYear)}`,
      nights: plural(nightsOf(b), 'noche', 'noches'),
      code: b.id.slice(0, SHORT_CODE_LENGTH).toUpperCase(),
      channel: SOURCE_META[b.source].label,
      channelCls: b.source.toLowerCase(),
      status: BOOKING_STATUS_META[b.status],
      when: this.whenLabel(b, now, next),
      total: formatMoney(b.totalAmount),
      booked: Number.isNaN(booked.getTime())
        ? ''
        : shortDay(booked, booked.getFullYear() !== arrival.getFullYear()),
    };
  }

  /** "3 estadías, 12 noches": cancelled bookings neither count as stays nor add nights. */
  private yearSummary(bookings: readonly CrmGuestBooking[]): string {
    const kept = bookings.filter((b) => b.status !== 'CANCELLED');
    const nights = kept.reduce((sum, b) => sum + nightsOf(b), 0);
    return `${plural(kept.length, 'estadía', 'estadías')}, ${plural(nights, 'noche', 'noches')}`;
  }

  private whenLabel(b: CrmGuestBooking, now: CrmGuestBooking | null, next: CrmGuestBooking | null): string {
    if (b.id === now?.id) return 'Ahora';
    if (b.id === next?.id) return 'Próxima';
    return '';
  }
}
