import { describe, expect, it } from 'vitest';
import { getRentalMode } from './property.model';

describe('getRentalMode', () => {
  it.each(['CASA', 'APARTAMENTO', 'VILLA'])('rents %s as a whole property', (propertyType) => {
    expect(getRentalMode({ propertyType })).toBe('ENTIRE');
  });

  it.each(['HOTEL', 'HOSTAL', 'GLAMPING'])('rents %s by rooms', (propertyType) => {
    expect(getRentalMode({ propertyType })).toBe('ROOMS');
  });
});
