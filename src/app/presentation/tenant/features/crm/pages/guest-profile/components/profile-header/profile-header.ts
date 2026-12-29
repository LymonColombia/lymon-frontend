import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  bootstrapCheck2,
  bootstrapPlusLg,
  bootstrapSearch,
  bootstrapX,
} from '@ng-icons/bootstrap-icons';

import {
  SOURCE_META,
  dayOf,
  formatMoney,
  formatPhone,
  initials,
  nightsOf,
  range,
  today,
} from '@/presentation/tenant/features/crm/guest-stays';
import { StayStatusComponent } from '@/presentation/tenant/features/crm/components/stay-status/stay-status';
import { GuestCategoriesComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/guest-categories/guest-categories';
import { GUEST_TAGS, tagLabel } from '@/presentation/tenant/features/crm/guest-tags';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';

/** One placeholder per history row while the stays load. */
const SKELETON_ROWS = range(4);
const SINCE = new Intl.DateTimeFormat('es-CO', { month: 'short', year: 'numeric' });

interface HistoryRow {
  label: string;
  value: string;
}

function mostFrequent<T extends string>(values: readonly T[]): T | null {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: T | null = null;
  for (const [value, count] of counts) if (best === null || count > (counts.get(best) ?? 0)) best = value;
  return best;
}

/**
 * The profile's persistent column: who the guest is (the page's h1), where they stand today, contact,
 * tags and their history in four or five figures. The page projects its actions in through [appProfileActions].
 */
@Component({
  selector: 'app-profile-header',
  standalone: true,
  imports: [NgIcon, NgTemplateOutlet, StayStatusComponent, GuestCategoriesComponent],
  providers: [
    provideIcons({ bootstrapCheck2, bootstrapPlusLg, bootstrapSearch, bootstrapX }),
  ],
  templateUrl: './profile-header.html',
  styleUrls: ['../../../../styles/crm-ui.css', './profile-header.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'closeTags()',
  },
})
export class ProfileHeaderComponent {
  private readonly tagsArea = viewChild<ElementRef<HTMLElement>>('tagsArea');
  private readonly tagsTrigger = viewChild<ElementRef<HTMLButtonElement>>('tagsTrigger');
  private readonly tagInput = viewChild<ElementRef<HTMLInputElement>>('tagInput');
  readonly state = inject(GuestProfileStateService);

  readonly tagLabel = tagLabel;
  readonly allTags = GUEST_TAGS;
  readonly skeletonRows = SKELETON_ROWS;
  readonly isTagsOpen = signal(false);
  readonly tagQuery = signal('');

  readonly initials = computed(() => initials(this.state.guest()?.name ?? ''));
  readonly phone = computed(() => formatPhone(this.state.guest()?.phone ?? ''));
  readonly since = computed(() => {
    const first = this.state.stays().at(-1);
    // with no stays the summary already says so; the contact line stays about contact
    return first ? `Cliente desde ${SINCE.format(dayOf(first.checkIn)).replace('.', '')}` : '';
  });

  readonly shownTags = computed(() => {
    const q = this.tagQuery().trim().toLowerCase();
    return q ? GUEST_TAGS.filter((t) => tagLabel(t).toLowerCase().includes(q)) : GUEST_TAGS;
  });

  /** Stays and nights count every real stay; spend only the finished ones, which are paid. */
  readonly history = computed<HistoryRow[]>(() => {
    const stays = this.state.stays();
    const on = today();
    const paid = stays.filter((s) => dayOf(s.checkOut) <= on).reduce((sum, s) => sum + s.totalAmount, 0);
    const nights = stays.reduce((sum, s) => sum + nightsOf(s), 0);
    const source = mostFrequent(stays.map((s) => s.source));
    const rows: HistoryRow[] = [
      { label: 'Estadías', value: String(stays.length) },
      { label: 'Noches', value: String(nights) },
      { label: 'Gasto total', value: formatMoney(paid) },
      { label: 'Canal habitual', value: source ? SOURCE_META[source].label : 'Sin datos' },
    ];
    const favourite = mostFrequent(stays.map((s) => s.propertyName).filter(Boolean));
    if (favourite && new Set(stays.map((s) => s.propertyId)).size > 1) {
      rows.push({ label: 'Propiedad favorita', value: favourite });
    }
    return rows;
  });

  constructor() {
    // the popover's search takes the focus as soon as it opens, so typing filters at once
    afterRenderEffect(() => {
      if (this.isTagsOpen()) this.tagInput()?.nativeElement.focus();
    });
  }

  isTagged(tag: string): boolean {
    return this.state.tags().includes(tag);
  }

  toggleTags(): void {
    this.tagQuery.set('');
    this.isTagsOpen.update((v) => !v);
  }

  /** Closes the popover; keyboard closes hand the focus back to the trigger. */
  closeTags(returnFocus = true): void {
    if (!this.isTagsOpen()) return;
    this.isTagsOpen.set(false);
    if (returnFocus) this.tagsTrigger()?.nativeElement.focus();
  }

  onDocumentClick(event: MouseEvent): void {
    const area = this.tagsArea()?.nativeElement;
    // a click elsewhere has its own target, so the focus stays where it landed
    if (this.isTagsOpen() && area && !event.composedPath().includes(area)) this.closeTags(false);
  }
}
