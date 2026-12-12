import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { PropertyType, RentalMode, getRentalMode } from '@/domain/shared/property/property.model';
import { PROPERTY_TYPES, PROPERTY_TYPE_LABELS } from '@/domain/shared/property/property.constants';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { InputComponent } from '@/presentation/shared/components/input/input';
import { TimePickerComponent } from '@/presentation/tenant/features/properties/pages/properties/components/time-picker/time-picker';
import {
  AddressMapPickerComponent,
  NominatimResult,
} from '@/presentation/tenant/features/properties/pages/properties/components/address-map-picker/address-map-picker';
import {
  MediaGalleryInputComponent,
  MediaGalleryState,
} from '@/presentation/tenant/components/media-gallery-input/media-gallery-input';
import { MediaItem } from '@/domain/tenant/storage/storage.model';

@Component({
  selector: 'app-property-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    InputComponent,
    AddressMapPickerComponent,
    TimePickerComponent,
    MediaGalleryInputComponent,
  ],
  templateUrl: './property-form.html',
  styleUrl: './property-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PropertyFormComponent {
  readonly form = input.required<FormGroup>();
  /** How a property is rented is chosen once, when it is created. */
  readonly creating = input(true);
  /** Stored gallery photos of the property being edited. */
  readonly galleryItems = input<MediaItem[]>([]);
  readonly galleryChange = output<MediaGalleryState>();

  protected readonly typeLabels = PROPERTY_TYPE_LABELS;
  protected readonly modes: readonly { key: RentalMode; label: string; hint: string }[] = [
    { key: 'ENTIRE', label: 'El alojamiento entero', hint: 'Casa, apartamento o villa' },
    { key: 'ROOMS', label: 'Habitaciones', hint: 'Hotel, hostal o glamping' },
  ];

  protected bad(name: string): boolean {
    const control = this.form().controls[name];
    return control.invalid && control.touched;
  }

  protected type(): PropertyType {
    return this.form().controls['propertyType'].value as PropertyType;
  }

  protected mode(): RentalMode {
    return getRentalMode({ propertyType: this.type() });
  }

  protected typesFor(mode: RentalMode): PropertyType[] {
    return PROPERTY_TYPES.filter((t) => getRentalMode({ propertyType: t }) === mode);
  }

  protected pickMode(mode: RentalMode): void {
    if (mode !== this.mode()) this.pickType(this.typesFor(mode)[0]);
  }

  protected pickType(type: PropertyType): void {
    this.form().controls['propertyType'].setValue(type);
    this.form().controls['propertyType'].markAsDirty();
  }

  onGeocodeResult(result: NominatimResult): void {
    const address = result.address;
    if (!address) return;

    const current = this.form().getRawValue();
    this.form().patchValue({
      city: address.city ?? address.town ?? address.village ?? current.city,
      state: address.state ?? current.state,
      country: address.country ?? current.country,
      zipCode: address.postcode ?? current.zipCode,
    });
  }
}
