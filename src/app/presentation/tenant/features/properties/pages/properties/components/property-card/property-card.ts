import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  bootstrapBuildingFill,
  bootstrapBuildingsFill,
  bootstrapHouseDoorFill,
  bootstrapHouseFill,
  bootstrapThreeDots,
  bootstrapTreeFill,
} from '@ng-icons/bootstrap-icons';
import { Property, RentalMode, Unit, getRentalMode } from '@/domain/shared/property/property.model';
import { propertyTypeLabel } from '@/domain/shared/property/property.constants';
import { UiMenuComponent } from '@/presentation/shared/ui/ui-menu/ui-menu';
import { UiMenuItemComponent } from '@/presentation/shared/ui/ui-menu/ui-menu-item';
import { money } from '@/presentation/tenant/utils/format';

// keyed by the API's string: a type this app does not know yet falls back to the house
const TYPE_ICONS: Partial<Record<string, string>> = {
  HOTEL: 'bootstrapBuildingsFill',
  CASA: 'bootstrapHouseFill',
  APARTAMENTO: 'bootstrapBuildingFill',
  VILLA: 'bootstrapHouseDoorFill',
  HOSTAL: 'bootstrapBuildingFill',
  GLAMPING: 'bootstrapTreeFill',
};

const MODE_LABELS: Record<RentalMode, string> = {
  ENTIRE: 'Alojamiento entero',
  ROOMS: 'Por habitaciones',
};

export interface PropertyStat {
  label: string;
  value: string;
}

/** Cover of one property: photo, where it is, how it is rented and three figures for tonight. */
@Component({
  selector: 'app-property-card',
  imports: [RouterLink, NgIcon, UiMenuComponent, UiMenuItemComponent],
  providers: [
    provideIcons({
      bootstrapBuildingFill,
      bootstrapBuildingsFill,
      bootstrapHouseDoorFill,
      bootstrapHouseFill,
      bootstrapThreeDots,
      bootstrapTreeFill,
    }),
  ],
  templateUrl: './property-card.html',
  styleUrl: './property-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PropertyCardComponent {
  readonly property = input.required<Property>();
  /** Its units; `null` while they load. */
  readonly units = input<Unit[] | null>(null);
  /** Stays holding each unit tonight, by unit id. */
  readonly occupied = input<ReadonlyMap<string, number>>(new Map());

  readonly edit = output<Property>();
  readonly viewInventory = output<string>();
  readonly delete = output<Property>();

  protected readonly mode = computed(() => getRentalMode(this.property()));
  protected readonly modeLabel = computed(() => MODE_LABELS[this.mode()]);
  protected readonly typeLabel = computed(
    () => propertyTypeLabel(this.property().propertyType),
  );
  protected readonly typeIcon = computed(
    () => TYPE_ICONS[this.property().propertyType] ?? 'bootstrapHouseFill',
  );
  /** By rooms: the Habitaciones view on this property. Whole: its own sheet. */
  protected readonly link = computed(() => {
    const id = this.property().id;
    return this.mode() === 'ENTIRE'
      ? { path: ['/admin/properties', id], params: null }
      : { path: ['/admin/units'], params: { propertyId: id } };
  });

  /** What to say instead of figures when there is nothing to count yet. */
  protected readonly note = computed(() => {
    const units = this.units();
    if (!units || units.length > 0) return null;
    return this.mode() === 'ENTIRE' ? 'Sin precio ni capacidad.' : 'Sin habitaciones.';
  });

  protected readonly stats = computed<PropertyStat[] | null>(() => {
    const units = this.units();
    if (!units?.length) return null;
    return this.mode() === 'ENTIRE' ? this.entireStats(units[0]) : this.roomStats(units);
  });

  private entireStats(unit: Unit): PropertyStat[] {
    const busy = (this.occupied().get(unit.id) ?? 0) > 0;
    return [
      { label: 'Por noche', value: unit.pricePerNight ? money(unit.pricePerNight) : 'Sin precio' },
      { label: 'Huéspedes', value: String(unit.maxGuests ?? 0) },
      { label: 'Hoy', value: busy ? 'Ocupada' : 'Libre' },
    ];
  }

  private roomStats(units: Unit[]): PropertyStat[] {
    const copies = (u: Unit) => Math.max(1, u.inventoryCount ?? 1);
    const total = units.reduce((sum, u) => sum + copies(u), 0);
    const taken = units.reduce((sum, u) => sum + Math.min(this.occupied().get(u.id) ?? 0, copies(u)), 0);
    const prices = units.map((u) => u.pricePerNight ?? 0).filter((p) => p > 0);
    return [
      { label: 'Habitaciones', value: String(total) },
      { label: 'Hoy', value: `${taken} de ${total}` },
      { label: 'Desde', value: prices.length ? money(Math.min(...prices)) : 'Sin precio' },
    ];
  }
}
