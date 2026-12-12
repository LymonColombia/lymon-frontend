import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  bootstrapArrowRight,
  bootstrapCalendar3,
  bootstrapCheckCircle,
  bootstrapChevronDown,
  bootstrapCompass,
  bootstrapHouseDoor,
  bootstrapPeople,
  bootstrapPerson,
  bootstrapSearch,
  bootstrapShieldLock,
  bootstrapXCircle,
  bootstrapXLg,
} from '@ng-icons/bootstrap-icons';

import { GetAuditLogsUseCase } from '@/domain/tenant/audit-log/use-cases/get-audit-logs.use-case';
import { AuditLogEntry, AuditLogFilters, AuditLogResponse } from '@/domain/tenant/audit-log/audit-log.model';
import { TenantPageLayoutComponent } from '@/presentation/tenant/layout/tenant-page-layout/tenant-page-layout';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import {
  AREAS,
  AREA_KEYS,
  AreaKey,
  DetailRow,
  PERIODS,
  PERIOD_KEYS,
  PeriodKey,
  Sentence,
  actorName,
  areaIcon,
  areaLabel,
  describe,
  detailRows,
  fullDate,
  groupByDay,
  periodRange,
  timeOf,
} from './audit-log.utils';

/** One page of the log; "Ver más" asks for the next one and adds it below. */
const LIMIT = 40;
/** The API is asked once typing pauses, not on every key. */
const SEARCH_DEBOUNCE_MS = 300;
const SKELETON_DAYS = [5, 3];
const DEFAULT_PERIOD: PeriodKey = 'todo';
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const SESSION_EXPIRED = 'Tu sesión ha expirado. Vuelve a iniciar sesión.';
const LOAD_FAILED = 'Error al cargar los registros. Inténtalo de nuevo.';

interface Person {
  readonly id: string;
  /** Unknown until an entry of theirs arrives, when the filter came from a shared URL. */
  readonly name: string | null;
}

interface PageRequest {
  readonly filters: AuditLogFilters;
  readonly page: number;
}

type Outcome = { req: PageRequest; res: AuditLogResponse } | { req: PageRequest; status: number };

/** An entry with everything the template shows worked out once, not on every change detection. */
interface EntryView {
  readonly entry: AuditLogEntry;
  readonly id: string;
  readonly createdAt: string;
  readonly sentence: Sentence;
  readonly area: string;
  readonly areaIcon: string;
  readonly time: string;
  readonly full: string;
  readonly rows: readonly DetailRow[];
}

@Component({
  selector: 'app-audit-log',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TenantPageLayoutComponent, UiButtonComponent, NgIcon],
  providers: [
    provideIcons({
      bootstrapArrowRight,
      bootstrapCalendar3,
      bootstrapCheckCircle,
      bootstrapChevronDown,
      bootstrapCompass,
      bootstrapHouseDoor,
      bootstrapPeople,
      bootstrapPerson,
      bootstrapSearch,
      bootstrapShieldLock,
      bootstrapXCircle,
      bootstrapXLg,
    }),
  ],
  templateUrl: './audit-log.html',
  styleUrls: ['../../../../styles/skeleton.css', './audit-log.css'],
})
export class AuditLogComponent implements OnInit {
  private readonly getAuditLogsUseCase = inject(GetAuditLogsUseCase);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly areas = AREAS;
  readonly periods = PERIODS;
  readonly skeletonDays = SKELETON_DAYS.map((rows, i) => ({ i, rows: Array.from({ length: rows }, (_, r) => r) }));

  /** True until the first page lands, and again whenever a filter leaves the list empty. */
  readonly isLoading = signal(true);
  /** A new filter is on its way while the old results stay on screen. */
  readonly refreshing = signal(false);
  readonly loadingMore = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly forbiddenError = signal(false);
  readonly items = signal<AuditLogEntry[]>([]);
  readonly total = signal(0);
  readonly currentPage = signal(1);

  readonly query = signal('');
  private readonly search = signal('');
  readonly area = signal<AreaKey | null>(null);
  readonly period = signal<PeriodKey>(DEFAULT_PERIOD);
  readonly dateFrom = signal('');
  readonly dateTo = signal('');
  readonly person = signal<Person | null>(null);
  readonly openIds = signal<ReadonlySet<string>>(new Set());

  readonly entries = computed<EntryView[]>(() =>
    this.items().map((entry) => ({
      entry,
      id: entry.id,
      createdAt: entry.createdAt,
      sentence: describe(entry),
      area: areaLabel(entry.entityType),
      areaIcon: areaIcon(entry.entityType),
      time: timeOf(entry.createdAt),
      full: fullDate(entry.createdAt),
      rows: detailRows(entry),
    })),
  );
  readonly days = computed(() => groupByDay(this.entries(), new Date()));
  readonly remaining = computed(() => Math.max(0, this.total() - this.items().length));
  readonly nextCount = computed(() => Math.min(LIMIT, this.remaining()));
  readonly hasFilters = computed(
    () => !!this.search() || this.area() !== null || this.period() !== DEFAULT_PERIOD || this.person() !== null,
  );

  /** The view's state as Spanish URL params, defaults left out, as in the CRM. */
  readonly queryParams = computed<Params>(() => ({
    q: this.search() || null,
    area: this.area(),
    periodo: this.period() === DEFAULT_PERIOD ? null : this.period(),
    desde: this.period() === 'fechas' && this.dateFrom() ? this.dateFrom() : null,
    hasta: this.period() === 'fechas' && this.dateTo() ? this.dateTo() : null,
    persona: this.person()?.id ?? null,
  }));

  private readonly typed = new Subject<string>();
  private readonly requests = new Subject<PageRequest>();

  constructor() {
    this.readUrl(this.route.snapshot.queryParamMap.get.bind(this.route.snapshot.queryParamMap));

    effect(() => {
      const queryParams = this.queryParams();
      untracked(() => {
        void this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
      });
    });

    this.typed
      .pipe(
        debounceTime(SEARCH_DEBOUNCE_MS),
        map((value) => value.trim()),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((value) => {
        this.search.set(value);
        this.reload();
      });

    // a newer request cancels the one in flight, so a slow answer never overwrites a fresh filter
    this.requests
      .pipe(
        switchMap((req) => this.fetch(req)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((outcome) => this.settle(outcome));
  }

  ngOnInit(): void {
    this.reload();
  }

  // ---------- Filters ----------

  onQuery(value: string): void {
    this.query.set(value);
    this.typed.next(value);
  }

  clearQuery(input: HTMLInputElement): void {
    this.query.set('');
    this.typed.next('');
    input.focus();
  }

  setArea(key: AreaKey | null): void {
    if (this.area() === key) return;
    this.area.set(key);
    this.reload();
  }

  setPeriod(key: PeriodKey): void {
    if (this.period() === key) return;
    this.period.set(key);
    // picking "Fechas" waits for the days; every other period applies at once
    if (key !== 'fechas' || this.dateFrom() || this.dateTo()) this.reload();
  }

  setDateFrom(value: string): void {
    this.dateFrom.set(value);
    this.reload();
  }

  setDateTo(value: string): void {
    this.dateTo.set(value);
    this.reload();
  }

  filterByPerson(view: EntryView): void {
    this.person.set({ id: view.entry.userId, name: view.sentence.actor });
    this.reload();
  }

  clearPerson(): void {
    this.person.set(null);
    this.reload();
  }

  clearFilters(): void {
    this.query.set('');
    // drops a search still waiting out its debounce, so it cannot come back after the reset
    this.typed.next('');
    this.search.set('');
    this.area.set(null);
    this.period.set(DEFAULT_PERIOD);
    this.dateFrom.set('');
    this.dateTo.set('');
    this.person.set(null);
    this.reload();
  }

  isPersonFiltered(view: EntryView): boolean {
    return this.person()?.id === view.entry.userId;
  }

  // ---------- List ----------

  toggle(id: string): void {
    this.openIds.update((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  isOpen(id: string): boolean {
    return this.openIds().has(id);
  }

  loadMore(): void {
    if (this.loadingMore() || this.remaining() === 0) return;
    this.loadingMore.set(true);
    this.requests.next({ filters: this.filters(), page: this.currentPage() + 1 });
  }

  retry(): void {
    this.reload();
  }

  /** Asks for the first page under the current filters. */
  private reload(): void {
    this.errorMessage.set(null);
    this.forbiddenError.set(false);
    this.loadingMore.set(false);
    if (this.items().length) this.refreshing.set(true);
    else this.isLoading.set(true);
    this.requests.next({ filters: this.filters(), page: 1 });
  }

  private filters(): AuditLogFilters {
    const area = AREAS.find((a) => a.key === this.area());
    return {
      userId: this.person()?.id,
      entityTypes: area?.types,
      search: this.search() || undefined,
      ...periodRange(this.period(), new Date(), this.dateFrom(), this.dateTo()),
    };
  }

  private fetch(req: PageRequest): Observable<Outcome> {
    return this.getAuditLogsUseCase.execute({ ...req.filters, page: req.page, limit: LIMIT }).pipe(
      map((res): Outcome => ({ req, res })),
      catchError((err: HttpErrorResponse) => of<Outcome>({ req, status: err.status })),
    );
  }

  private settle(outcome: Outcome): void {
    this.isLoading.set(false);
    this.refreshing.set(false);
    this.loadingMore.set(false);
    if ('status' in outcome) {
      this.fail(outcome.status);
      return;
    }
    const { req, res } = outcome;
    if (req.page === 1) {
      this.items.set(res.items);
      this.openIds.set(new Set());
    } else {
      // a row that slid to the next page while someone acted is not shown twice
      const seen = new Set(this.items().map((i) => i.id));
      this.items.update((items) => [...items, ...res.items.filter((i) => !seen.has(i.id))]);
    }
    this.total.set(res.total);
    this.currentPage.set(req.page);
    this.namePerson();
  }

  /** A person filter from a shared link only knows the id; the first entry tells the name. */
  private namePerson(): void {
    const person = this.person();
    if (!person || person.name) return;
    const entry = this.items().find((i) => i.userId === person.id);
    if (entry) this.person.set({ id: person.id, name: actorName(entry) });
  }

  private fail(status: number): void {
    if (status === HTTP_FORBIDDEN) {
      this.forbiddenError.set(true);
    } else if (status === HTTP_UNAUTHORIZED) {
      this.errorMessage.set(SESSION_EXPIRED);
    } else {
      this.errorMessage.set(LOAD_FAILED);
    }
  }

  /** Reads the view's state from the URL, ignoring anything it does not recognise. */
  private readUrl(get: (key: string) => string | null): void {
    const q = (get('q') ?? '').trim();
    this.query.set(q);
    this.search.set(q);
    const area = get('area');
    if (area && AREA_KEYS.has(area)) this.area.set(area as AreaKey);
    const period = get('periodo');
    if (period && PERIOD_KEYS.has(period)) this.period.set(period as PeriodKey);
    this.dateFrom.set(get('desde') ?? '');
    this.dateTo.set(get('hasta') ?? '');
    const person = get('persona');
    if (person) this.person.set({ id: person, name: null });
  }
}
