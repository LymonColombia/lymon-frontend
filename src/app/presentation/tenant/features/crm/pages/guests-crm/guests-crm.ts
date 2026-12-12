import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, catchError, from, map, mergeMap, of } from 'rxjs';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  bootstrapArrowDownUp,
  bootstrapArrowUp,
  bootstrapChevronRight,
  bootstrapSearch,
  bootstrapXLg,
} from '@ng-icons/bootstrap-icons';

import { CrmGuest, CrmGuestBooking } from '@/domain/tenant/crm/crm-guest.model';
import { GetCrmGuestBookingsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guest-bookings.use-case';
import { GetCrmGuestsUseCase } from '@/domain/tenant/crm/use-cases/get-crm-guests.use-case';
import { ButtonComponent } from '@/presentation/shared/components/button/button';
import { TenantPageLayoutComponent } from '@/presentation/tenant/layout/tenant-page-layout/tenant-page-layout';
import { CrmPagerComponent } from '@/presentation/tenant/features/crm/components/pager/pager';
import { StayStatusComponent } from '@/presentation/tenant/features/crm/components/stay-status/stay-status';
import {
  StayStatus,
  StayStatusKey,
  formatPhone,
  formatStayRange,
  initials,
  referenceStay,
  stayPlace,
  stayProximity,
  stayStatus,
  staysOf,
} from '@/presentation/tenant/features/crm/guest-stays';
import { GUEST_TAGS, tagLabel } from '@/presentation/tenant/features/crm/guest-tags';
import { GuestProfileNavState } from '@/presentation/tenant/features/crm/guest-profile-nav';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';

type StatusFilter = 'all' | Exclude<StayStatusKey, 'none'>;
type SortKey = 'name' | 'stays' | 'recent';
type SortDir = 1 | -1;
type ListedGuest = CrmGuest & { id: string };

interface GuestRow {
  guest: ListedGuest;
  id: string;
  name: string;
  email: string;
  phone: string;
  initials: string;
  tags: string[];
  /** False until the guest's bookings have arrived; the stay cells shimmer meanwhile. */
  loaded: boolean;
  /** Properties the guest has booked, for the topbar's property scope. */
  propertyIds: ReadonlySet<string>;
  stays: number;
  status: StayStatus;
  reference: CrmGuestBooking | null;
  proximity: number;
  haystack: string;
}

const PAGE_SIZE = 12;
const VISIBLE_TAGS = 2;
/** Bookings are fetched per guest; a few at a time keeps the API and the browser calm. */
const BOOKINGS_CONCURRENCY = 4;
const GUESTS_ROUTE = '/admin/crm/guests';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
/** Re-sort motion: rows glide to their new place; new ones fade in once the others start moving. */
const ROW_MOVE_MS = 320;
const ROW_FADE_MS = 220;
const ROW_FADE_DELAY_MS = 80;
const ROW_EASING = 'cubic-bezier(0.2, 0.7, 0.2, 1)';

const STATUS_CHIPS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'in', label: 'Hospedados' },
  { key: 'soon', label: 'Por llegar' },
  { key: 'past', label: 'Anteriores' },
];
const STATUS_KEYS = new Set<string>(STATUS_CHIPS.map((c) => c.key));
const SORT_KEYS = new Set<string>(['name', 'stays', 'recent']);
const DEFAULT_SORT: SortKey = 'recent';

const LOADING_STATUS: StayStatus = { key: 'none', label: 'Cargando', tone: 'off' };

@Component({
  selector: 'app-guests-crm',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TenantPageLayoutComponent, ButtonComponent, NgIcon, StayStatusComponent, RouterLink, CrmPagerComponent],
  providers: [
    provideIcons({
      bootstrapArrowDownUp,
      bootstrapArrowUp,
      bootstrapChevronRight,
      bootstrapSearch,
      bootstrapXLg,
    }),
  ],
  templateUrl: './guests-crm.html',
  styleUrls: ['../../styles/crm-ui.css', './guests-crm.css'],
})
export class GuestsCrmComponent implements OnInit {
  private readonly getCrmGuestsUseCase = inject(GetCrmGuestsUseCase);
  private readonly getCrmGuestBookingsUseCase = inject(GetCrmGuestBookingsUseCase);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly scope = inject(PropertyScopeService);

  readonly tags = GUEST_TAGS;
  readonly tagLabel = tagLabel;
  readonly visibleTags = VISIBLE_TAGS;
  readonly skeletonRows = Array.from({ length: 6 }, (_, i) => i);

  readonly isLoading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly rows = signal<GuestRow[]>([]);

  readonly query = signal('');
  readonly statusFilter = signal<StatusFilter>('all');
  readonly activeTags = signal<ReadonlySet<string>>(new Set());
  readonly sortKey = signal<SortKey>(DEFAULT_SORT);
  readonly sortDir = signal<SortDir>(1);
  readonly page = signal(0);

  private loadSub?: Subscription;
  private bookingsSub?: Subscription;

  /** The chosen property's id; a computed, so a fresh object for the same property does not reload. */
  private readonly scopeId = computed(() => this.scope.selected()?.id);

  /** "Mostrando: …" names what the topbar's property scope actually filters to. */
  readonly scopeLine = computed(() => `Mostrando: ${this.scope.selected()?.name ?? 'todas las propiedades'}`);

  /** Guests who booked the property chosen in the topbar; every guest when none is chosen. */
  readonly scopedRows = computed(() => {
    const propertyId = this.scope.selected()?.id;
    return propertyId ? this.rows().filter((r) => r.propertyIds.has(propertyId)) : this.rows();
  });

  readonly statusChips = computed(() => {
    const rows = this.scopedRows();
    return STATUS_CHIPS.map((chip) => ({
      ...chip,
      count: chip.key === 'all' ? rows.length : rows.filter((r) => r.status.key === chip.key).length,
    }));
  });

  readonly filteredRows = computed(() => {
    const q = this.query().trim().toLowerCase();
    const status = this.statusFilter();
    const tags = this.activeTags();
    const dir = this.sortDir();
    const key = this.sortKey();

    return this.scopedRows()
      .filter((r) => status === 'all' || r.status.key === status)
      .filter((r) => tags.size === 0 || r.tags.some((t) => tags.has(t)))
      .filter((r) => !q || r.haystack.includes(q))
      .sort((a, b) => {
        const byName = a.name.localeCompare(b.name, 'es');
        if (key === 'name') return dir * byName;
        if (key === 'stays') return dir * (a.stays - b.stays) || byName;
        return dir * (a.proximity - b.proximity) || byName;
      });
  });

  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filteredRows().length / PAGE_SIZE)));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount() - 1));
  readonly pageRows = computed(() => {
    const start = this.currentPage() * PAGE_SIZE;
    return this.filteredRows().slice(start, start + PAGE_SIZE);
  });
  readonly pageLine = computed(() => {
    const total = this.filteredRows().length;
    if (!total) return '';
    const start = this.currentPage() * PAGE_SIZE;
    return `${start + 1}–${Math.min(total, start + PAGE_SIZE)} de ${total}`;
  });
  readonly hasFilters = computed(
    () =>
      !!this.query().trim() ||
      this.statusFilter() !== 'all' ||
      this.activeTags().size > 0 ||
      this.scope.selected() !== null,
  );

  /** The list's state as URL params; defaults are left out so a clean list has a clean URL. */
  readonly queryParams = computed<Params>(() => ({
    q: this.query().trim() || null,
    estado: this.statusFilter() === 'all' ? null : this.statusFilter(),
    etiquetas: this.activeTags().size ? [...this.activeTags()].join(',') : null,
    orden: this.sortParam(),
    pagina: this.currentPage() > 0 ? this.currentPage() + 1 : null,
  }));

  constructor() {
    // the list loads for the property chosen in the topbar, and again whenever it changes
    effect(() => {
      const propertyId = this.scopeId();
      untracked(() => this.loadGuests(propertyId));
    });

    // filters, sort and page live in the URL: back, reload and shared links keep them
    effect(() => {
      const queryParams = this.queryParams();
      untracked(() => {
        void this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
      });
    });
  }

  ngOnInit(): void {
    this.readUrl(this.route.snapshot.queryParamMap.get.bind(this.route.snapshot.queryParamMap));
  }

  onQuery(value: string): void {
    this.query.set(value);
    this.page.set(0);
  }

  clearQuery(input: HTMLInputElement): void {
    this.onQuery('');
    input.focus();
  }

  setStatus(key: StatusFilter): void {
    this.statusFilter.set(key);
    this.page.set(0);
  }

  toggleTag(tag: string): void {
    this.activeTags.update((current) => {
      const next = new Set(current);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
    this.page.set(0);
  }

  isTagOn(tag: string): boolean {
    return this.activeTags().has(tag);
  }

  sortBy(key: SortKey): void {
    const before = this.rowTops();
    if (this.sortKey() === key) {
      this.sortDir.update((d) => (d === 1 ? -1 : 1));
    } else {
      this.sortKey.set(key);
      // more stays first reads better; names and dates start from the top
      this.sortDir.set(key === 'stays' ? -1 : 1);
    }
    this.page.set(0);
    afterNextRender(() => this.playReorder(before), { injector: this.injector });
  }

  ariaSort(key: SortKey): 'ascending' | 'descending' | 'none' {
    if (this.sortKey() !== key) return 'none';
    return this.sortDir() === 1 ? 'ascending' : 'descending';
  }

  isDesc(key: SortKey): boolean {
    return this.sortKey() === key && this.sortDir() === -1;
  }

  private rowElements(): HTMLElement[] {
    return [...this.host.nativeElement.querySelectorAll<HTMLElement>('tr.g-row[data-id]')];
  }

  /** Where each visible row sits before a re-sort, by guest id. */
  private rowTops(): Map<string, number> {
    return new Map(this.rowElements().map((tr) => [tr.dataset['id'] ?? '', tr.getBoundingClientRect().top]));
  }

  /**
   * FLIP: rows that stay on the page glide from where they were to where the new order puts them,
   * rows new to the page fade in; nothing moves for people who asked for less motion.
   */
  private playReorder(before: Map<string, number>): void {
    if (globalThis.matchMedia?.(REDUCED_MOTION_QUERY).matches) return;
    for (const tr of this.rowElements()) {
      const top = before.get(tr.dataset['id'] ?? '');
      if (top === undefined) {
        tr.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], {
          duration: ROW_FADE_MS,
          easing: 'ease-out',
          delay: ROW_FADE_DELAY_MS,
          fill: 'backwards',
        });
        continue;
      }
      const dy = top - tr.getBoundingClientRect().top;
      if (dy !== 0) {
        tr.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], {
          duration: ROW_MOVE_MS,
          easing: ROW_EASING,
        });
      }
    }
  }

  clearFilters(): void {
    this.scope.select(null);
    this.query.set('');
    this.statusFilter.set('all');
    this.activeTags.set(new Set());
    this.page.set(0);
  }

  prevPage(): void {
    this.page.set(Math.max(0, this.currentPage() - 1));
  }

  nextPage(): void {
    this.page.set(Math.min(this.pageCount() - 1, this.currentPage() + 1));
  }

  retry(): void {
    this.loadGuests(this.scopeId());
  }

  /** Opens the profile handing over the guest (saves a refetch) and the filters (for the way back). */
  profileLink(row: GuestRow): string[] {
    return [GUESTS_ROUTE, row.id];
  }

  /** Hands the profile the guest (no refetch) and the list's filters (for its back link). */
  navState(row: GuestRow): GuestProfileNavState {
    return { guest: row.guest, listQuery: this.queryParams() };
  }

  stayRange(stay: CrmGuestBooking): string {
    return formatStayRange(stay);
  }

  stayPlace(stay: CrmGuestBooking): string {
    return stayPlace(stay);
  }

  /** "name-desc" style sort for the URL; null for the default order. */
  private sortParam(): string | null {
    if (this.sortKey() === DEFAULT_SORT && this.sortDir() === 1) return null;
    const dir = this.sortDir() === 1 ? 'asc' : 'desc';
    return `${this.sortKey()}-${dir}`;
  }

  /** Reads the list's state from the URL, ignoring anything it does not recognise. */
  private readUrl(get: (key: string) => string | null): void {
    this.query.set(get('q') ?? '');
    const status = get('estado');
    if (status && STATUS_KEYS.has(status)) this.statusFilter.set(status as StatusFilter);
    const tags = (get('etiquetas') ?? '').split(',').filter((t) => GUEST_TAGS.includes(t));
    this.activeTags.set(new Set(tags));
    const [key, dir] = (get('orden') ?? '').split('-');
    if (SORT_KEYS.has(key)) {
      this.sortKey.set(key as SortKey);
      this.sortDir.set(dir === 'desc' ? -1 : 1);
    }
    const page = Number(get('pagina'));
    if (Number.isInteger(page) && page > 1) this.page.set(page - 1);
  }

  private loadGuests(propertyId?: string): void {
    this.loadSub?.unsubscribe();
    this.bookingsSub?.unsubscribe();
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.loadSub = this.getCrmGuestsUseCase
      .execute({ propertyId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (guests) => {
          const listed = guests.filter((g): g is ListedGuest => !!g.id?.trim());
          // the list brings each guest's bookings; a guest without them fills in from its own request
          this.rows.set(listed.map((g) => this.toRow(g, g.bookings ?? null)));
          this.isLoading.set(false);
          this.loadBookings(listed.filter((g) => !g.bookings));
        },
        error: (error: HttpErrorResponse) => {
          this.isLoading.set(false);
          this.errorMessage.set(this.errorText(error.status));
        },
      });
  }

  // shortcut: one bookings request per guest, only for an API whose list does not send bookings yet;
  // remove once every backend the app talks to does.
  private loadBookings(guests: ListedGuest[]): void {
    if (guests.length === 0) return;
    this.bookingsSub = from(guests)
      .pipe(
        mergeMap(
          (guest) =>
            this.getCrmGuestBookingsUseCase.execute(guest.id).pipe(
              // a guest whose bookings fail still shows, just without stays
              catchError(() => of<CrmGuestBooking[]>([])),
              map((bookings) => this.toRow(guest, bookings)),
            ),
          BOOKINGS_CONCURRENCY,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((row) => this.rows.update((rows) => rows.map((r) => (r.id === row.id ? row : r))));
  }

  private toRow(guest: ListedGuest, bookings: CrmGuestBooking[] | null): GuestRow {
    const phone = formatPhone(guest.phone ?? '');
    const list = bookings ?? [];
    return {
      guest,
      id: guest.id,
      name: guest.name,
      email: guest.email,
      phone,
      initials: initials(guest.name),
      tags: (guest.tags ?? []).filter((t) => t.trim()),
      loaded: bookings !== null,
      propertyIds: new Set(list.map((b) => b.propertyId)),
      stays: staysOf(list).length,
      status: bookings ? stayStatus(list) : LOADING_STATUS,
      reference: referenceStay(list),
      proximity: stayProximity(list),
      haystack: `${guest.name} ${guest.email} ${guest.phone} ${phone}`.toLowerCase(),
    };
  }

  private errorText(status: number): string {
    if (status === 401) return 'Tu sesión expiró. Inicia sesión nuevamente.';
    if (status === 403) return 'No tienes permisos para ver los huéspedes.';
    return 'No se pudo cargar la lista de huéspedes.';
  }
}
