import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { CrmRepository } from '@/domain/tenant/crm/crm.repository';
import { SaveGuestCategoryUseCase } from './save-guest-category.use-case';

describe('SaveGuestCategoryUseCase', () => {
  let useCase: SaveGuestCategoryUseCase;
  let repositoryMock: { saveGuestCategory: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    repositoryMock = {
      saveGuestCategory: vi.fn().mockReturnValue(of({ id: 'c1', name: 'VIP', discountPercent: 15 })),
    };
    TestBed.configureTestingModule({
      providers: [SaveGuestCategoryUseCase, { provide: CrmRepository, useValue: repositoryMock }],
    });
    useCase = TestBed.inject(SaveGuestCategoryUseCase);
  });

  it('should trim the name and forward the id when saving', () => {
    useCase.execute({ name: '  VIP  ', discountPercent: 15 }, 'c1').subscribe();

    expect(repositoryMock.saveGuestCategory).toHaveBeenCalledWith({ name: 'VIP', discountPercent: 15 }, 'c1');
  });

  it('should pass an undefined id when creating', () => {
    useCase.execute({ name: 'VIP', discountPercent: 15 }).subscribe();

    expect(repositoryMock.saveGuestCategory).toHaveBeenCalledWith({ name: 'VIP', discountPercent: 15 }, undefined);
  });
});
