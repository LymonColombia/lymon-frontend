import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  effect,
  untracked,
  signal,
  viewChild,
} from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { TenantPageActionsDirective, TenantPageLayoutComponent } from '@/presentation/tenant/layout/tenant-page-layout/tenant-page-layout';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { PageCrumbService } from '@/presentation/tenant/services/page-crumb.service';
import { PropertyScopeService } from '@/presentation/tenant/services/property-scope.service';
import { UiDialogComponent } from '@/presentation/shared/ui/ui-dialog/ui-dialog';
import { UiDrawerComponent } from '@/presentation/shared/ui/ui-drawer/ui-drawer';
import { UiIconComponent } from '@/presentation/shared/ui/ui-icon/ui-icon';
import { GetUnitsUseCase } from '@/domain/shared/property/use-cases/get-units.use-case';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { GetUnitUseCase } from '@/domain/shared/property/use-cases/get-unit.use-case';
import { DeleteUnitUseCase } from '@/domain/shared/property/use-cases/delete-unit.use-case';
import { GetReservationsUseCase } from '@/domain/shared/reservation/use-cases/get-reservations.use-case';
import { Property, Unit, getRentalMode } from '@/domain/shared/property/property.model';
import { propertyTypeLabel } from '@/domain/shared/property/property.constants';
import { ROOM_MESSAGES } from '@/domain/shared/property/room.constants';
import { todayNumber } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';
import { occupiedTonight } from '@/presentation/tenant/utils/occupancy';
import { plural } from '@/presentation/tenant/utils/format';
import { UnitFormModalComponent } from './components/unit-form-modal/unit-form-modal';
import { RoomsTableComponent } from './components/rooms-table/rooms-table';
import { UnitSheetComponent } from './components/unit-sheet/unit-sheet';
import { filterRows, toRoomRow } from './property-units.utils';

/** URL param that keeps the search, like the CRM's Spanish params. */
const SEARCH_PARAM = 'buscar';
const PROPERTY_PARAM = 'propertyId';
const ALL = 'all';
const isRooms = (p: Property): boolean => getRentalMode(p) === 'ROOMS';

/**
 * Rooms. With `?propertyId` (or a property chosen in the header picker), one property's rooms: a
 * table of room types, or the sheet of its single unit when it is rented whole. Without it, every
 * room of every property in one table. Adding and editing happen in a side panel.
 */
@Component({
  selector: 'app-property-units',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TenantPageLayoutComponent,
    TenantPageActionsDirective,
    UiButtonComponent,
    UiDialogComponent,
    UiDrawerComponent,
    UiIconComponent,
    UnitFormModalComponent,
    RoomsTableComponent,
    UnitSheetComponent,
  ],
  templateUrl: './property-units.html',
  styleUrl: './property-units.css',
})
export class PropertyUnitsComponent {
  private static readonly DEFAULT_PROPERTY_NAME = 'Propiedad';
  // shortcut: every reservation, like the dashboard; ask the API for tonight's occupancy per unit when tenants outgrow it.
  private static readonly RESERVATIONS_LIMIT = 10000;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly getUnitsUseCase = inject(GetUnitsUseCase);
  private readonly getPropertiesUseCase = inject(GetPropertiesUseCase);
  private readonly getUnitUseCase = inject(GetUnitUseCase);
  private readonly deleteUnitUseCase = inject(DeleteUnitUseCase);
  private readonly getReservationsUseCase = inject(GetReservationsUseCase);
  private readonly pageCrumb = inject(PageCrumbService);
  private readonly scope = inject(PropertyScopeService);
  private loading = new Subscription();
  private tonightRequested = false;
  /** The header scope last matched to the URL; undefined until the first sync. */
  private syncedScope: string | null | undefined = undefined;

  /** `/admin/properties/:propertyId`: one property's own page, outside the picker. */
  private readonly fixedPid = toSignal(this.route.paramMap.pipe(map((p) => p.get(PROPERTY_PARAM))), {
    initialValue: this.route.snapshot.paramMap.get(PROPERTY_PARAM),
  });
  private readonly queryPid = toSignal(this.route.queryParamMap.pipe(map((p) => p.get(PROPERTY_PARAM))), {
    initialValue: this.route.snapshot.queryParamMap.get(PROPERTY_PARAM),
  });
  private readonly pidParam = computed(() => this.fixedPid() ?? this.queryPid());
  /** What to load: one property, all of them, or nothing while a redirect to the chosen property is pending. */
  private readonly loadKey = computed(() => {
    const pid = this.pidParam();
    if (pid) return pid;
    if (!this.scope.loaded() || this.scope.shown()) return null;
    return ALL;
  });

  readonly isLoading = signal(true);
  readonly isLoadingEdit = signal(false);
  readonly isDeleting = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly propertyId = signal<string | null>(null);
  readonly propertyName = signal<string>(PropertyUnitsComponent.DEFAULT_PROPERTY_NAME);
  readonly propertyType = signal<string | null>(null);
  readonly property = signal<Property | null>(null);
  readonly units = signal<Unit[]>([]);
  /** In the all-properties view, the property each unit belongs to. */
  readonly places = signal<ReadonlyMap<string, Property>>(new Map());
  readonly propertiesCount = signal(0);
  /** Full units (beds, channels) by id, fetched after the list; the list endpoint leaves them out. */
  readonly details = signal<ReadonlyMap<string, Unit>>(new Map());
  readonly occupied = signal<ReadonlyMap<string, number>>(new Map());
  readonly query = signal('');
  readonly showUnitModal = signal(false);
  readonly editingUnit = signal<Unit | null>(null);
  readonly showDeleteConfirm = signal(false);
  readonly unitToDelete = signal<Unit | null>(null);
  protected readonly unitForm = viewChild(UnitFormModalComponent);

  readonly allMode = computed(() => !this.propertyId());
  readonly title = computed(() => (this.allMode() ? 'Habitaciones' : this.propertyName()));

  /** The property of the unit in the panel: the page's own, or the row's in the all-properties view. */
  readonly drawerProperty = computed(() => {
    if (!this.allMode()) return this.property();
    const unit = this.editingUnit();
    return unit ? (this.places().get(unit.id) ?? null) : null;
  });
  readonly drawerEntire = computed(() => {
    if (!this.allMode()) return this.layout() === 'sheet';
    const p = this.drawerProperty();
    return !!p && getRentalMode(p) === 'ENTIRE';
  });

  constructor() {
    this.scope.load();
    // Habitaciones lists properties rented by rooms; a whole one has its sheet under Propiedades
    this.scope.restrict(isRooms);
    this.destroyRef.onDestroy(() => this.scope.restrict(null));
    // a whole property's own page reads Propiedades, then its name; under Habitaciones the picker already names it
    effect(() => {
      const name = this.propertyName();
      if (this.fixedPid()) this.pageCrumb.set([{ label: 'Propiedades', route: '/admin/properties' }, { label: name }]);
      else this.pageCrumb.clear();
    });
    this.destroyRef.onDestroy(() => this.pageCrumb.clear());
    effect(() => {
      const key = this.loadKey();
      if (key) untracked(() => this.load(key === ALL ? null : key));
    });
    effect(() => {
      if (!this.scope.loaded() || this.fixedPid()) return;
      const chosen = this.scope.shown()?.id ?? null;
      const pid = this.queryPid();
      untracked(() => this.syncScope(chosen, pid));
    });
  }

  /**
   * Keeps the header picker and the URL on the same property. The picker moving sends the URL after
   * it; a URL arriving (a property card, back, a link) moves the picker.
   */
  private syncScope(chosen: string | null, pid: string | null): void {
    const first = this.syncedScope === undefined;
    if (!first && chosen !== this.syncedScope) {
      this.followPicker(chosen, pid);
    } else if (pid) {
      this.followUrl(chosen, pid);
    } else if (first && chosen) {
      // the picker remembers a property from last time: open on it
      this.syncedScope = chosen;
      this.showProperty(chosen, true);
    } else {
      if (chosen) this.scope.select(null);
      this.syncedScope = null;
    }
  }

  private followPicker(chosen: string | null, pid: string | null): void {
    this.syncedScope = chosen;
    if (chosen !== pid) this.showProperty(chosen, false);
  }

  /** A whole property has no rooms to list: its own page holds its sheet. */
  private followUrl(chosen: string | null, pid: string): void {
    const target = this.scope.properties().find((p) => p.id === pid);
    if (target && !isRooms(target)) {
      this.router.navigate(['/admin/properties', pid], { replaceUrl: true });
      return;
    }
    if (chosen !== pid) this.scope.select(pid);
    this.syncedScope = pid;
  }

  private showProperty(id: string | null, replaceUrl: boolean): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [PROPERTY_PARAM]: id, [SEARCH_PARAM]: null },
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }

  readonly mode = computed(() => {
    const type = this.propertyType();
    return type ? getRentalMode({ propertyType: type }) : 'ROOMS';
  });

  /** A whole property shows its one unit as a sheet; older data with several units keeps the table. */
  readonly layout = computed(() => (this.mode() === 'ENTIRE' && this.units().length <= 1 ? 'sheet' : 'table'));

  readonly sheetUnit = computed(() => {
    const unit = this.units()[0];
    return unit ? (this.details().get(unit.id) ?? unit) : null;
  });

  readonly rows = computed(() => {
    const places = this.allMode() ? this.places() : null;
    return this.units().map((u) => toRoomRow(this.details().get(u.id) ?? u, this.occupied(), places?.get(u.id)?.name));
  });
  readonly visibleRows = computed(() => filterRows(this.rows(), this.query()));
  readonly detailsReady = computed(() => this.units().every((u) => this.details().has(u.id)));

  /** "Hotel en Cartagena. 21 habitaciones en 5 tipos." */
  readonly subtitle = computed(() => {
    if (this.allMode()) return this.allSubtitle();
    const p = this.property();
    const where = p ? `${propertyTypeLabel(p.propertyType)} en ${p.city}.` : '';
    if (this.isLoading() || this.layout() === 'sheet') return where;
    const rows = this.rows();
    if (rows.length === 0) return `${where} Sin habitaciones.`.trim();
    const total = rows.reduce((sum, r) => sum + r.copies, 0);
    return `${where} ${plural(total, 'habitación', 'habitaciones')}.`.trim();
  });

  readonly drawerHeading = computed(() => {
    if (this.drawerEntire()) return this.editingUnit() ? 'Editar ficha' : 'Completar ficha';
    return this.editingUnit() ? 'Editar habitación' : 'Nueva habitación';
  });

  /** "41 habitaciones en 8 propiedades." */
  private allSubtitle(): string {
    if (this.isLoading()) return '';
    const total = this.rows().reduce((sum, r) => sum + r.copies, 0);
    if (total === 0) return 'Sin habitaciones.';
    return `${plural(total, 'habitación', 'habitaciones')} en ${plural(this.propertiesCount(), 'propiedad', 'propiedades')}.`;
  }

  private load(pid: string | null): void {
    this.loading.unsubscribe();
    this.loading = new Subscription();
    this.propertyId.set(pid);
    // the picker already knows the property: name the page now instead of flashing a placeholder
    const known = pid ? (this.scope.properties().find((p) => p.id === pid) ?? null) : null;
    this.property.set(known);
    this.propertyName.set(known?.name ?? PropertyUnitsComponent.DEFAULT_PROPERTY_NAME);
    this.propertyType.set(known?.propertyType ?? null);
    this.isLoading.set(true);
    this.units.set([]);
    this.details.set(new Map());
    this.places.set(new Map());
    this.errorMessage.set(null);
    this.query.set(this.route.snapshot.queryParamMap.get(SEARCH_PARAM) ?? '');

    if (pid) {
      this.loading.add(
        this.getPropertiesUseCase.execute().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: (props) => {
            const found = props.find((p) => p.id === pid);
            if (found) {
              this.property.set(found);
              this.propertyName.set(found.name);
              this.propertyType.set(found.propertyType);
            }
          },
          error: () => { this.errorMessage.set('No se pudo cargar la información de la propiedad.'); },
        }),
      );
    }
    this.reloadUnits();
    if (!this.tonightRequested) this.loadTonight();
  }

  private reloadUnits(): void {
    const pid = this.propertyId();
    if (pid) this.loadUnits(pid);
    else this.loadAllUnits();
  }

  /** Every property's units, in the order of the property list. */
  private loadAllUnits(): void {
    this.isLoading.set(true);
    this.loading.add(
      this.getPropertiesUseCase
        .execute()
        .pipe(
          map((props) => props.filter(isRooms)),
          switchMap((props) =>
            props.length
              ? forkJoin(
                  props.map((p) =>
                    this.getUnitsUseCase.execute(p.id).pipe(
                      catchError(() => of<Unit[]>([])),
                      map((units) => ({ p, units })),
                    ),
                  ),
                )
              : of([]),
          ),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe({
          next: (groups) => {
            const units = groups.flatMap((g) => g.units);
            this.places.set(new Map(groups.flatMap((g) => g.units.map((u) => [u.id, g.p] as const))));
            this.propertiesCount.set(groups.length);
            this.units.set(units);
            this.isLoading.set(false);
            this.loadDetails(units);
          },
          error: () => {
            this.errorMessage.set(ROOM_MESSAGES.loadError);
            this.isLoading.set(false);
          },
        }),
    );
  }

  private loadUnits(propertyId: string): void {
    this.isLoading.set(true);
    this.loading.add(this.getUnitsUseCase.execute(propertyId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (units) => {
        this.units.set(units);
        this.isLoading.set(false);
        this.loadDetails(units);
      },
      error: () => {
        this.errorMessage.set(ROOM_MESSAGES.loadError);
        this.isLoading.set(false);
      },
    }));
  }

  // shortcut: one GET per unit for beds and channels; drop it once the list endpoint returns them.
  private loadDetails(units: Unit[]): void {
    if (!units.length) return;
    this.loading.add(
      forkJoin(units.map((u) => this.getUnitUseCase.execute(u.id).pipe(catchError(() => of(u)))))
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((full) => this.details.set(new Map(full.map((u) => [u.id, u])))),
    );
  }

  private loadTonight(): void {
    this.tonightRequested = true;
    this.getReservationsUseCase
      .execute({ page: 1, limit: PropertyUnitsComponent.RESERVATIONS_LIMIT })
      .pipe(
        map((r) => r.reservations ?? []),
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((stays) => this.occupied.set(occupiedTonight(stays, todayNumber())));
  }

  retry(): void {
    this.errorMessage.set(null);
    this.reloadUnits();
  }

  onQuery(value: string): void {
    this.query.set(value);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [SEARCH_PARAM]: value.trim() || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  navigateToCreateUnit(): void {
    this.editingUnit.set(null);
    this.successMessage.set(null);
    this.errorMessage.set(null);
    this.showUnitModal.set(true);
  }

  closeUnitModal(): void {
    this.showUnitModal.set(false);
    this.editingUnit.set(null);
  }

  onDrawerOpenChange(open: boolean): void {
    if (!open) this.closeUnitModal();
  }

  /** Edits by id, so the table and the sheet can both hand over their row. */
  openEditById(id: string): void {
    const unit = this.units().find((u) => u.id === id);
    if (unit) this.openEditUnit(unit);
  }

  openDeleteById(id: string): void {
    const unit = this.units().find((u) => u.id === id);
    if (unit) this.openDeleteConfirm(unit);
  }

  openEditUnit(unit: Unit): void {
    this.isLoadingEdit.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.getUnitUseCase
      .execute(unit.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (fullUnit) => {
          this.editingUnit.set(fullUnit);
          this.showUnitModal.set(true);
          this.isLoadingEdit.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.isLoadingEdit.set(false);
          this.errorMessage.set(err.error?.message ?? ROOM_MESSAGES.loadEditError);
        },
      });
  }

  openDeleteConfirm(unit: Unit): void {
    this.unitToDelete.set(unit);
    this.showDeleteConfirm.set(true);
    this.errorMessage.set(null);
  }

  cancelDelete(): void {
    this.showDeleteConfirm.set(false);
    this.unitToDelete.set(null);
  }

  confirmDelete(): void {
    const unit = this.unitToDelete();
    if (!unit) return;
    this.isDeleting.set(true);
    this.deleteUnitUseCase
      .execute(unit.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.handleDeleteSuccess(),
        error: (err: HttpErrorResponse) => this.handleDeleteError(err),
      });
  }

  private handleDeleteSuccess(): void {
    this.isDeleting.set(false);
    this.showDeleteConfirm.set(false);
    this.unitToDelete.set(null);
    this.successMessage.set(ROOM_MESSAGES.deleteSuccess);
    this.reloadUnits();
  }

  private handleDeleteError(err: HttpErrorResponse): void {
    this.isDeleting.set(false);
    this.errorMessage.set(err.error?.message ?? ROOM_MESSAGES.deleteError);
  }

  onUnitSaved(): void {
    const wasEditing = !!this.editingUnit();
    this.showUnitModal.set(false);
    this.editingUnit.set(null);
    this.successMessage.set(
      wasEditing ? ROOM_MESSAGES.updateSuccess : ROOM_MESSAGES.createSuccess,
    );
    this.reloadUnits();
  }
}
