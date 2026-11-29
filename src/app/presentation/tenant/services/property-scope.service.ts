import { Injectable, computed, inject, signal } from '@angular/core';
import { catchError, finalize, of } from 'rxjs';

import { Property } from '@/domain/shared/property/property.model';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';

/** Route data key: a route that filters by the chosen property sets it to true. */
export const PROPERTY_SCOPE_ROUTE_DATA = 'propertyScope';

/**
 * Which property the admin is looking at. The topbar's scope pill writes it; a view that honours it
 * reads it and declares so in its route data, and the pill only shows on those views, so it never
 * claims a filter that is not applied.
 */
@Injectable({ providedIn: 'root' })
export class PropertyScopeService {
  private readonly getProperties = inject(GetPropertiesUseCase);

  private readonly _properties = signal<Property[]>([]);
  private readonly _isLoading = signal(false);
  private readonly _selectedId = signal<string | null>(null);
  private requested = false;

  readonly properties = this._properties.asReadonly();
  readonly isLoading = this._isLoading.asReadonly();
  readonly selectedId = this._selectedId.asReadonly();
  readonly selected = computed(() => this._properties().find((p) => p.id === this._selectedId()) ?? null);

  /** Loads the tenant's properties once; later calls reuse them. */
  ensureLoaded(): void {
    if (this.requested) return;
    this.requested = true;
    this._isLoading.set(true);
    this.getProperties
      .execute()
      .pipe(
        catchError(() => of<Property[]>([])),
        finalize(() => this._isLoading.set(false)),
      )
      .subscribe((properties) => this._properties.set(properties));
  }

  select(propertyId: string | null): void {
    this._selectedId.set(propertyId);
  }
}
