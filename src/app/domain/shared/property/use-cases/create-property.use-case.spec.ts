import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CreatePropertyUseCase } from './create-property.use-case';
import { PropertyRepository } from '@/domain/shared/property/property.repository';
import { CreatePropertyDto, PropertyType } from '@/domain/shared/property/property.model';

const dto = (propertyType: PropertyType) => ({ name: 'Casa', propertyType }) as CreatePropertyDto;

describe('CreatePropertyUseCase', () => {
  function setup() {
    const repo = { createProperty: vi.fn().mockReturnValue(of({})) };
    TestBed.configureTestingModule({ providers: [{ provide: PropertyRepository, useValue: repo }] });
    return { repo, useCase: TestBed.inject(CreatePropertyUseCase) };
  }

  it('asks for the single unit when the property is rented whole', () => {
    const { repo, useCase } = setup();
    useCase.execute(dto('CASA')).subscribe();
    expect(repo.createProperty).toHaveBeenCalledWith(dto('CASA'), true);
  });

  it('creates no unit for a property rented by rooms', () => {
    const { repo, useCase } = setup();
    useCase.execute(dto('HOTEL')).subscribe();
    expect(repo.createProperty).toHaveBeenCalledWith(dto('HOTEL'), false);
  });
});
