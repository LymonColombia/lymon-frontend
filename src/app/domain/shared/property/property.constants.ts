import { PropertyType } from './property.model';

/** Every type the API accepts, in the order they are offered. */
export const PROPERTY_TYPES: readonly PropertyType[] = ['CASA', 'APARTAMENTO', 'VILLA', 'HOTEL', 'HOSTAL', 'GLAMPING'];

export const PROPERTY_TYPE_LABELS: Readonly<Record<PropertyType, string>> = {
  HOTEL: 'Hotel',
  CASA: 'Casa',
  APARTAMENTO: 'Apartamento',
  VILLA: 'Villa',
  HOSTAL: 'Hostal',
  GLAMPING: 'Glamping',
};

const isPropertyType = (type: string): type is PropertyType => type in PROPERTY_TYPE_LABELS;

/** "HOTEL" → "Hotel"; a type this app does not know yet reads as the API sends it. */
export function propertyTypeLabel(type: string): string {
  return isPropertyType(type) ? PROPERTY_TYPE_LABELS[type] : type;
}
