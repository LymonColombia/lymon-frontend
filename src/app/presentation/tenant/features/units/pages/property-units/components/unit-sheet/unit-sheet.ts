import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { bootstrapHouseDoor } from '@ng-icons/bootstrap-icons';
import { Unit } from '@/domain/shared/property/property.model';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { money, plural } from '@/presentation/tenant/utils/format';
import { tonightLabel } from '@/presentation/tenant/utils/occupancy';
import { CHANNEL_LABELS, RoomChannel, bedsLabel, channelsOf } from '../../property-units.utils';

interface SheetFact {
  label: string;
  value: string;
  muted?: boolean;
}

/** The single unit of a property rented whole, read as one sheet: photo, figures, amenities. */
@Component({
  selector: 'app-unit-sheet',
  imports: [NgIcon, UiButtonComponent],
  providers: [provideIcons({ bootstrapHouseDoor })],
  templateUrl: './unit-sheet.html',
  styleUrl: './unit-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnitSheetComponent {
  /** `null` when the property has no unit yet. */
  readonly unit = input<Unit | null>(null);
  readonly loading = input(false);
  /** Booked tonight. */
  readonly busy = input(false);

  /** Opens the side panel to create the missing unit. */
  readonly complete = output<void>();
  readonly edit = output<string>();

  protected readonly channelLabels = CHANNEL_LABELS;

  protected readonly channels = computed<RoomChannel[]>(() => {
    const unit = this.unit();
    return unit ? channelsOf(unit) : [];
  });

  protected readonly facts = computed<SheetFact[]>(() => {
    const u = this.unit();
    if (!u) return [];
    const max = u.maxGuests ?? 0;
    return [
      { label: 'Por noche', value: u.pricePerNight ? money(u.pricePerNight) : 'Sin precio', muted: !u.pricePerNight },
      { label: 'Huéspedes', value: `Hasta ${max}` },
      { label: 'Camas', value: bedsLabel(u) },
      { label: 'Baños', value: plural(u.bathroomsCount ?? 0, 'baño', 'baños') },
      { label: 'Hoy', value: tonightLabel(this.busy() ? 1 : 0, 1) },
    ];
  });
}
