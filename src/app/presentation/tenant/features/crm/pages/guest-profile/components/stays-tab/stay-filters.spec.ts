import { CrmGuestBooking } from '@/domain/tenant/crm/crm-guest.model';
import { NO_STAY_FILTERS, matchesStayFilters } from './stay-filters';

const stay: CrmGuestBooking = {
  id: 'b1',
  propertyId: 'p1',
  propertyName: 'Casa Laureles',
  unitId: 'u1',
  unitName: 'Hab. 204',
  checkIn: '2025-12-26T00:00:00.000Z',
  checkOut: '2026-01-02T00:00:00.000Z',
  status: 'CHECKED_OUT',
  totalAmount: 300,
  source: 'AIRBNB',
  createdAt: '2025-10-01T00:00:00.000Z',
};

describe('matchesStayFilters', () => {
  it('lets every stay through with no filters', () => {
    expect(matchesStayFilters(stay, NO_STAY_FILTERS)).toBe(true);
  });

  it('filters by place, status and channel', () => {
    expect(matchesStayFilters(stay, { ...NO_STAY_FILTERS, place: 'p1', status: 'CHECKED_OUT', channel: 'AIRBNB' })).toBe(true);
    expect(matchesStayFilters(stay, { ...NO_STAY_FILTERS, place: 'p2' })).toBe(false);
    expect(matchesStayFilters(stay, { ...NO_STAY_FILTERS, status: 'CANCELLED' })).toBe(false);
    expect(matchesStayFilters(stay, { ...NO_STAY_FILTERS, channel: 'BOOKING' })).toBe(false);
  });

  it('keeps a stay whose nights touch the range, even if it starts before it', () => {
    expect(matchesStayFilters(stay, { ...NO_STAY_FILTERS, from: '2026-01-01', to: '2026-01-31' })).toBe(true);
    expect(matchesStayFilters(stay, { ...NO_STAY_FILTERS, from: '2026-01-03' })).toBe(false);
    expect(matchesStayFilters(stay, { ...NO_STAY_FILTERS, to: '2025-12-25' })).toBe(false);
  });
});
