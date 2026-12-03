import { Injectable, computed, inject, signal } from '@angular/core';
import { catchError, finalize, of } from 'rxjs';

import { Property } from '@/domain/shared/property/property.model';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';

export const ALL_PROPERTIES = 'all';
const STORAGE_KEY = 'lyhost-property-scope';
/** Route data key: a route whose view filters by the chosen property sets it to true. */
export const PROPERTY_SCOPE_ROUTE_DATA = 'propertyScope';

/**
 * Which property the admin is looking at: one of them, or all. The header's picker writes it and
 * pages that show per-property data follow it; the picker shows only on routes that declare
 * PROPERTY_SCOPE_ROUTE_DATA, so it never claims a filter the view does not apply.
 */
@Injectable({ providedIn: 'root' })
export class PropertyScopeService {
  private readonly getProperties = inject(GetPropertiesUseCase);

  private readonly _properties = signal<Property[]>([]);
  private readonly _loaded = signal(false);
  private readonly _isLoading = signal(false);
  private readonly _scope = signal<string>(this.stored());
  private requested = false;

  readonly properties = this._properties.asReadonly();
  readonly loaded = this._loaded.asReadonly();
  readonly isLoading = this._isLoading.asReadonly();

  /** The property chosen, or `null` for all of them (also when the stored one is gone). */
  readonly selected = computed<Property | null>(() => {
    const id = this._scope();
    return this._properties().find((p) => p.id === id) ?? null;
  });

  /** Fetches the list once; call again with `force` after creating a property. */
  load(force = false): void {
    if (this.requested && !force) return;
    this.requested = true;
    this._isLoading.set(true);
    this.getProperties
      .execute()
      .pipe(
        catchError(() => of<Property[]>([])),
        finalize(() => this._isLoading.set(false)),
      )
      .subscribe((list) => {
        this._properties.set(list ?? []);
        this._loaded.set(true);
      });
  }

  select(id: string | null): void {
    const next = id ?? ALL_PROPERTIES;
    this._scope.set(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be blocked; the choice just won't survive a reload.
    }
  }

  private stored(): string {
    try {
      return localStorage.getItem(STORAGE_KEY) || ALL_PROPERTIES;
    } catch {
      return ALL_PROPERTIES;
    }
  }
}
