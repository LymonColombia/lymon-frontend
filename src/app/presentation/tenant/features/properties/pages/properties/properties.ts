import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule, FormBuilder, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import {
  TenantPageActionsDirective,
  TenantPageLayoutComponent,
} from '@/presentation/tenant/layout/tenant-page-layout/tenant-page-layout';
import { PropertyFormComponent } from './components/property-form/property-form';
import { PropertyCardComponent } from './components/property-card/property-card';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { UiDrawerComponent } from '@/presentation/shared/ui/ui-drawer/ui-drawer';
import { UiDialogComponent } from '@/presentation/shared/ui/ui-dialog/ui-dialog';
import { UiIconComponent } from '@/presentation/shared/ui/ui-icon/ui-icon';
import { GetUnitsUseCase } from '@/domain/shared/property/use-cases/get-units.use-case';
import { GetReservationsUseCase } from '@/domain/shared/reservation/use-cases/get-reservations.use-case';
import { occupiedTonight } from '@/presentation/tenant/utils/occupancy';
import { plural } from '@/presentation/tenant/utils/format';
import { todayNumber } from '@/presentation/tenant/features/reservations/components/reservation-calendar/calendar.utils';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { CreatePropertyUseCase } from '@/domain/shared/property/use-cases/create-property.use-case';
import { UpdatePropertyUseCase } from '@/domain/shared/property/use-cases/update-property.use-case';
import { DeletePropertyUseCase } from '@/domain/shared/property/use-cases/delete-property.use-case';
import { GetPropertyByIdUseCase } from '@/domain/shared/property/use-cases/get-property-by-id.use-case';
import { CancellationPolicy, PropertyDetail, PropertyType, UpdatePropertyDto, Property, Unit } from '@/domain/shared/property/property.model';
import { MediaItem, keyFromMediaUrl } from '@/domain/tenant/storage/storage.model';
import { MediaGalleryState } from '@/presentation/tenant/components/media-gallery-input/media-gallery-input';

@Component({
  selector: 'app-properties',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    ReactiveFormsModule,
    TenantPageLayoutComponent,
    TenantPageActionsDirective,
    PropertyFormComponent,
    PropertyCardComponent,
    UiButtonComponent,
    UiDrawerComponent,
    UiDialogComponent,
    UiIconComponent,
  ],
  templateUrl: './properties.html',
  styleUrls: ['./properties.css'],
})
export class PropertiesComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly getPropertiesUseCase = inject(GetPropertiesUseCase);
  private readonly createPropertyUseCase = inject(CreatePropertyUseCase);
  private readonly updatePropertyUseCase = inject(UpdatePropertyUseCase);
  private readonly deletePropertyUseCase = inject(DeletePropertyUseCase);
  private readonly getPropertyByIdUseCase = inject(GetPropertyByIdUseCase);
  private readonly getUnitsUseCase = inject(GetUnitsUseCase);
  private readonly getReservationsUseCase = inject(GetReservationsUseCase);
  private readonly router = inject(Router);

  readonly isLoading = signal(true);
  readonly isSaving = signal(false);
  readonly isDeleting = signal(false);
  readonly isLoadingEdit = signal(false);
  readonly showForm = signal(false);
  readonly showDeleteConfirm = signal(false);
  readonly editingProperty = signal<Property | null>(null);
  readonly propertyToDelete = signal<Property | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly properties = signal<Property[]>([]);
  /** Units of every property, by property id; `null` until they arrive. */
  readonly unitsByProperty = signal<ReadonlyMap<string, Unit[]> | null>(null);
  /** Stays holding each unit tonight, by unit id. */
  readonly occupied = signal<ReadonlyMap<string, number>>(new Map());
  protected readonly skeletons = [0, 1, 2];
  /** Stored photos of the property being edited; a new array resets the gallery. */
  readonly galleryItems = signal<MediaItem[]>([]);
  readonly gallery = signal<MediaGalleryState>({ items: [], busy: false });

  /** "3 propiedades: 2 por habitaciones y 1 completa." */
  readonly summary = computed(() => {
    const list = this.properties();
    if (this.isLoading()) return 'Cargando tus propiedades…';
    return list.length ? `${plural(list.length, 'propiedad', 'propiedades')}.` : '';
  });

  private static readonly DEFAULT_PROPERTY_TYPE: PropertyType = 'HOTEL';
  private static readonly DEFAULT_CANCELLATION_POLICY: CancellationPolicy = 'STANDARD';
  // shortcut: one call per property and every reservation, like the dashboard; ask the API for counts per property when tenants outgrow it.
  private static readonly RESERVATIONS_LIMIT = 10000;
  private static readonly PROPERTY_INVENTORY_ROUTE = '/admin/properties';

  readonly form = this.fb.group({
    name: ['', Validators.required],
    description: ['', Validators.required],
    propertyType: [PropertiesComponent.DEFAULT_PROPERTY_TYPE, Validators.required],
    addressLocation: [
      { address: '', lat: null, lng: null } as { address: string; lat: number | null; lng: number | null },
      addressLocationValidator,
    ],
    city: ['', Validators.required],
    state: ['', Validators.required],
    country: ['', Validators.required],
    zipCode: ['', Validators.required],
    checkInTime: ['', Validators.required],
    checkOutTime: ['', Validators.required],
    cancellationPolicy: [PropertiesComponent.DEFAULT_CANCELLATION_POLICY, Validators.required],
    hostPhone: ['', Validators.required],
    hostEmail: ['', [Validators.required, Validators.email]],
  });

  ngOnInit(): void {
    this.loadProperties();
  }

  loadProperties(): void {
    this.isLoading.set(true);
    this.getPropertiesUseCase
      .execute()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (props) => {
          this.properties.set(props);
          this.isLoading.set(false);
          this.loadFigures(props);
        },
        error: () => {
          this.errorMessage.set('No se pudieron cargar las propiedades.');
          this.isLoading.set(false);
        },
      });
  }

  /** Units and tonight's stays, for the figures on each card. A failure leaves the cards without figures. */
  private loadFigures(props: Property[]): void {
    this.unitsByProperty.set(null);
    const units$ = props.length
      ? forkJoin(props.map((p) => this.getUnitsUseCase.execute(p.id).pipe(catchError(() => of<Unit[]>([])))))
      : of<Unit[][]>([]);
    const stays$ = this.getReservationsUseCase
      .execute({ page: 1, limit: PropertiesComponent.RESERVATIONS_LIMIT })
      .pipe(map((r) => r.reservations ?? []), catchError(() => of([])));
    forkJoin([units$, stays$])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([lists, stays]) => {
        this.unitsByProperty.set(new Map(props.map((p, i) => [p.id, lists[i] ?? []])));
        this.occupied.set(occupiedTonight(stays, todayNumber()));
      });
  }

  unitsOf(propertyId: string): Unit[] | null {
    return this.unitsByProperty()?.get(propertyId) ?? null;
  }

  openForm(): void {
    this.editingProperty.set(null);
    this.resetFormDefaults();
    this.galleryItems.set([]);
    this.showForm.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);
  }

  closeForm(): void {
    this.showForm.set(false);
    this.editingProperty.set(null);
    // Stops uploads still travelling for the closed form.
    this.galleryItems.set([]);
    this.errorMessage.set(null);
    this.successMessage.set(null);
  }

  cancelForm(): void {
    this.closeForm();
    this.resetFormDefaults();
  }

  openEditForm(property: Property): void {
    this.isLoadingEdit.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.getPropertyByIdUseCase
      .execute(property.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail: PropertyDetail) => {
          this.form.patchValue({
            name: detail.name,
            propertyType: detail.propertyType,
            description: detail.description,
            addressLocation: {
              address: detail.address,
              lat: detail.location?.lat ?? null,
              lng: detail.location?.lng ?? null,
            } as { address: string; lat: number | null; lng: number | null },
            city: detail.city,
            state: detail.state,
            country: detail.country,
            zipCode: detail.zipCode,
            checkInTime: detail.checkInTime,
            checkOutTime: detail.checkOutTime,
            cancellationPolicy: detail.cancellationPolicy,
            hostPhone: detail.hostPhone,
            hostEmail: detail.hostEmail,
          });
          this.galleryItems.set((detail.mediaUrls ?? []).map((url) => ({ key: keyFromMediaUrl(url), url })));
          this.editingProperty.set(property);
          this.showForm.set(true);
          this.isLoadingEdit.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.isLoadingEdit.set(false);
          this.errorMessage.set(err.error?.message ?? 'No se pudo cargar la propiedad para editar.');
        },
      });
  }

  openDeleteConfirm(property: Property): void {
    this.propertyToDelete.set(property);
    this.showDeleteConfirm.set(true);
    this.errorMessage.set(null);
  }

  cancelDelete(): void {
    this.showDeleteConfirm.set(false);
    this.propertyToDelete.set(null);
  }

  confirmDelete(): void {
    const property = this.propertyToDelete();
    if (!property) {
      return;
    }
    this.isDeleting.set(true);
    this.deletePropertyUseCase
      .execute(property.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.isDeleting.set(false);
          this.showDeleteConfirm.set(false);
          this.propertyToDelete.set(null);
          this.successMessage.set('Propiedad eliminada.');
          this.loadProperties();
        },
        error: (err: HttpErrorResponse) => {
          this.isDeleting.set(false);
          this.errorMessage.set(
            err.error?.message ?? 'No se pudo eliminar la propiedad. Inténtalo de nuevo.',
          );
        },
      });
  }

  navigateToInventory(propertyId: string): void {
    this.router.navigate([PropertiesComponent.PROPERTY_INVENTORY_ROUTE, propertyId, 'inventory']);
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.gallery().busy) return;
    this.isSaving.set(true);
    this.errorMessage.set(null);

    const dto = this.buildPropertyDto();
    const mediaKeys = this.gallery().items.map((item) => item.key);
    const editingId = this.editingProperty()?.id;
    const action$ = editingId
      ? this.updatePropertyUseCase.execute(editingId, { ...dto, mediaKeys })
      : this.createWithGallery(dto, mediaKeys);
    const successMsg = editingId
      ? 'Cambios guardados.'
      : 'Propiedad creada.';
    const errorFallback = editingId
      ? 'No se pudieron guardar los cambios. Inténtalo de nuevo.'
      : 'No se pudo crear la propiedad. Inténtalo de nuevo.';

    action$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.successMessage.set(successMsg);
        this.showForm.set(false);
        this.editingProperty.set(null);
        this.resetFormDefaults();
        this.loadProperties();
      },
      error: (err: HttpErrorResponse) => {
        this.isSaving.set(false);
        this.errorMessage.set(err.error?.message ?? errorFallback);
      },
    });
  }

  /** The create endpoint takes no gallery: create, then store the photos on the new property. */
  private createWithGallery(dto: UpdatePropertyDto, mediaKeys: string[]): Observable<unknown> {
    return this.createPropertyUseCase.execute(dto).pipe(
      switchMap((response) => {
        const id = createdPropertyId(response);
        return id && mediaKeys.length ? this.updatePropertyUseCase.execute(id, { ...dto, mediaKeys }) : of(response);
      }),
    );
  }

  private buildPropertyDto(): UpdatePropertyDto {
    const raw = this.form.getRawValue();
    const addressLocation = raw.addressLocation as unknown as { address: string; lat: number; lng: number };
    return {
      name: raw.name!,
      description: raw.description!,
      propertyType: raw.propertyType!,
      address: addressLocation.address,
      city: raw.city!,
      state: raw.state!,
      country: raw.country!,
      zipCode: raw.zipCode!,
      location: { lat: addressLocation.lat, lng: addressLocation.lng },
      checkInTime: raw.checkInTime!,
      checkOutTime: raw.checkOutTime!,
      cancellationPolicy: raw.cancellationPolicy!,
      hostPhone: raw.hostPhone!,
      hostEmail: raw.hostEmail!,
    };
  }

  private resetFormDefaults(): void {
    this.form.reset({
      addressLocation: { address: '', lat: null, lng: null },
      propertyType: PropertiesComponent.DEFAULT_PROPERTY_TYPE,
      cancellationPolicy: PropertiesComponent.DEFAULT_CANCELLATION_POLICY,
    });
  }
}

// POST /properties answers { data: { propertyId } }.
function createdPropertyId(response: unknown): string | null {
  return (response as { data?: { propertyId?: string } } | null)?.data?.propertyId ?? null;
}

function addressLocationValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  if (value?.lat != null && value?.lng != null) {
    return null;
  }
  return { locationRequired: true };
}
