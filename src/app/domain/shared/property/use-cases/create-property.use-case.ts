import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { PropertyRepository } from '@/domain/shared/property/property.repository';
import { CreatePropertyDto, getRentalMode } from '@/domain/shared/property/property.model';

@Injectable({ providedIn: 'root' })
export class CreatePropertyUseCase {
  private readonly propertyRepository = inject(PropertyRepository);

  execute(data: CreatePropertyDto): Observable<unknown> {
    // A property rented whole is its one unit: the API creates it alongside.
    return this.propertyRepository.createProperty(data, getRentalMode(data) === 'ENTIRE');
  }
}
