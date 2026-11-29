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
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  bootstrapCheck2,
  bootstrapEnvelope,
  bootstrapPlusLg,
  bootstrapSearch,
  bootstrapTelephone,
  bootstrapX,
} from '@ng-icons/bootstrap-icons';

import {
  dayOf,
  formatMoney,
  formatPhone,
  formatShortDate,
  lastStartedStay,
  nightsOf,
  today,
} from '@/presentation/tenant/features/crm/guest-stays';
import { GUEST_TAGS, tagLabel } from '@/presentation/tenant/features/crm/guest-tags';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';

interface KeyStat {
  label: string;
  value: string;
  sub: string;
}

/** The guest's contact, tags and the four numbers staff look for first. */
@Component({
  selector: 'app-profile-header',
  standalone: true,
  imports: [NgIcon],
  providers: [
    provideIcons({ bootstrapCheck2, bootstrapEnvelope, bootstrapPlusLg, bootstrapSearch, bootstrapTelephone, bootstrapX }),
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
  readonly isTagsOpen = signal(false);
  readonly tagQuery = signal('');

  readonly phone = computed(() => formatPhone(this.state.guest()?.phone ?? ''));
  readonly since = computed(() => {
    const first = this.state.stays().at(-1);
    // with no stays the summary already says so; the contact line stays about contact
    return first ? `Cliente desde ${formatShortDate(first.checkIn)}` : '';
  });

  readonly shownTags = computed(() => {
    const q = this.tagQuery().trim().toLowerCase();
    return q ? GUEST_TAGS.filter((t) => tagLabel(t).toLowerCase().includes(q)) : GUEST_TAGS;
  });

  readonly keyStats = computed<KeyStat[]>(() => {
    const stays = this.state.stays();
    const on = today();
    const done = stays.filter((s) => dayOf(s.checkOut) <= on);
    const nights = stays.reduce((sum, s) => sum + nightsOf(s), 0);
    const paid = done.reduce((sum, s) => sum + s.totalAmount, 0);
    const last = lastStartedStay(stays, on);
    return [
      {
        label: 'Estadías',
        value: String(stays.length),
        sub: `${done.length} ${done.length === 1 ? 'terminada' : 'terminadas'}`,
      },
      {
        label: 'Noches',
        value: String(nights),
        sub: stays.length ? `${(nights / stays.length).toFixed(1).replace('.', ',')} por estadía` : '',
      },
      { label: 'Total gastado', value: formatMoney(paid), sub: 'En estadías terminadas' },
      {
        label: 'Última visita',
        value: last ? formatShortDate(last.checkIn) : 'Ninguna',
        sub: last ? last.propertyName || '' : 'Aún no llega',
      },
    ];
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
