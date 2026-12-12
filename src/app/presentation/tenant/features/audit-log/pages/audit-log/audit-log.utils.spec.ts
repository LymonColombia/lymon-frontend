import { AuditLogEntry } from '@/domain/tenant/audit-log/audit-log.model';
import {
  AREAS,
  areaLabel,
  dayLabel,
  describe as sentence,
  detailRows,
  fieldLabel,
  formatValue,
  groupByDay,
  periodRange,
} from './audit-log.utils';

const entry = (overrides: Partial<AuditLogEntry> = {}): AuditLogEntry => ({
  id: 'e1',
  userId: 'u1',
  userEmail: 'marta@example.com',
  userName: 'Marta Ortiz',
  action: 'PROPERTY_DELETED',
  entityType: 'PROPERTY',
  entityId: 'p1',
  entityName: 'Casa Laureles',
  createdAt: '2026-12-11T15:30:00.000Z',
  ...overrides,
});

describe('audit-log sentence', () => {
  it('names who, what and which record', () => {
    expect(sentence(entry())).toEqual({
      actor: 'Marta Ortiz',
      verb: 'eliminó',
      link: 'la propiedad',
      name: 'Casa Laureles',
      tone: 'danger',
    });
  });

  it('falls back to an indefinite record when the name is gone', () => {
    expect(sentence(entry({ entityName: undefined }))).toMatchObject({ verb: 'eliminó', link: 'una propiedad', name: null });
  });

  it('names the guest behind a reservation', () => {
    const s = sentence(entry({ action: 'RESERVATION_CANCELLED', entityType: 'RESERVATION', entityName: 'Lucía Restrepo' }));
    expect(s).toMatchObject({ verb: 'canceló', link: 'la reserva de', name: 'Lucía Restrepo', tone: 'danger' });
  });

  it('says "su" when people act on their own account', () => {
    const s = sentence(entry({ action: 'USER_PASSWORD_CHANGED', entityType: 'USER', entityId: 'u1' }));
    expect(s).toMatchObject({ verb: 'cambió su contraseña', link: '', name: null, tone: 'plain' });
  });

  it('uses the invited email when the new person has no name yet', () => {
    const s = sentence(
      entry({ action: 'USER_INVITED', entityType: 'USER', entityId: 'u2', entityName: undefined, metadata: { invitedEmail: 'ana@example.com' } }),
    );
    expect(s).toMatchObject({ verb: 'invitó', link: 'a', name: 'ana@example.com' });
  });

  it('falls back to the email, then to "Alguien", for the actor', () => {
    expect(sentence(entry({ userName: undefined })).actor).toBe('marta@example.com');
    expect(sentence(entry({ userName: undefined, userEmail: '' })).actor).toBe('Alguien');
  });

  it('marks what moved a stay forward apart from what undid one', () => {
    const paid = sentence(entry({ action: 'RESERVATION_PAID', entityType: 'RESERVATION', entityName: 'Lucía Restrepo' }));
    expect(paid).toMatchObject({ verb: 'registró el pago', link: 'de la reserva de', tone: 'done' });
    expect(sentence(entry({ action: 'PROPERTY_UPDATED' })).tone).toBe('plain');
  });

  it('still reads an action newer than this client', () => {
    const s = sentence(entry({ action: 'SOMETHING_NEW' as AuditLogEntry['action'] }));
    expect(s).toMatchObject({ verb: 'something new', name: null });
  });
});

describe('audit-log areas', () => {
  it('puts every entity type in exactly one area', () => {
    const types = AREAS.flatMap((a) => a.types);
    expect(new Set(types).size).toBe(types.length);
    expect(areaLabel('RESERVATION')).toBe('Reservas');
    expect(areaLabel('UNIT')).toBe('Propiedades');
  });
});

describe('audit-log detail', () => {
  it('lists snapshot changes before and after, and skips the now redundant field list', () => {
    const rows = detailRows(
      entry({
        action: 'UNIT_UPDATED',
        previousValue: { pricePerNight: 250000, name: 'Suite' },
        newValue: { pricePerNight: 300000, name: 'Suite Mar' },
        metadata: { changedFields: ['pricePerNight', 'name'] },
        ipAddress: '10.0.0.1',
      }),
    );
    expect(rows).toEqual([
      { label: 'Precio por noche', before: '$ 250.000', after: '$ 300.000' },
      { label: 'Nombre', before: 'Suite', after: 'Suite Mar' },
      { label: 'Correo', value: 'marta@example.com' },
      { label: 'IP', value: '10.0.0.1' },
    ]);
  });

  it('reads before/after pairs and plain facts from the metadata', () => {
    const rows = detailRows(
      entry({ userName: undefined, metadata: { inventoryCount: { before: 3, after: 5 }, reason: 'Doble reserva', unitId: 'x' } }),
    );
    expect(rows).toEqual([
      { label: 'Inventario', before: '3', after: '5' },
      { label: 'Motivo', value: 'Doble reserva' },
    ]);
  });

  it('formats values a person can read', () => {
    expect(formatValue('refundAmount', 120000)).toBe('$ 120.000');
    expect(formatValue('isActive', false)).toBe('No');
    expect(formatValue('note', null)).toBe('Sin valor');
    expect(formatValue('tags', ['vip', 'familia'])).toBe('vip, familia');
  });

  it('formats dates, keeping a bare day on the day it names', () => {
    expect(formatValue('checkOut', '2026-12-20')).toBe('20 de dic de 2026');
    expect(formatValue('updatedAt', '2026-12-20T15:00:00.000Z')).toMatch(/dic.* 2026/);
    expect(formatValue('note', '2026-12-20 llamar al huésped')).toBe('2026-12-20 llamar al huésped');
    expect(formatValue('checkIn', '2026-13-45')).toBe('2026-13-45');
    expect(fieldLabel('checkInTime')).toBe('Check in time');
  });
});

describe('audit-log time', () => {
  const now = new Date(2026, 11, 11, 18, 0);

  it('labels today, yesterday and older days', () => {
    expect(dayLabel(new Date(2026, 11, 11, 8), now)).toBe('Hoy');
    expect(dayLabel(new Date(2026, 11, 10, 23), now)).toBe('Ayer');
    expect(dayLabel(new Date(2026, 11, 8, 9), now)).toMatch(/^Martes, 8 de diciembre$/);
    expect(dayLabel(new Date(2025, 11, 8, 9), now)).toMatch(/2025/);
  });

  it('groups consecutive entries by local day', () => {
    const at = (d: number, h: number) => ({ createdAt: new Date(2026, 11, d, h).toISOString() });
    const groups = groupByDay([at(11, 9), at(11, 8), at(10, 20), at(8, 7)], now);
    expect(groups.map((g) => [g.label, g.items.length])).toEqual([
      ['Hoy', 2],
      ['Ayer', 1],
      [expect.stringMatching(/8 de diciembre/), 1],
    ]);
  });

  it('turns periods into API bounds', () => {
    expect(periodRange('todo', now)).toEqual({});
    expect(periodRange('hoy', now).dateFrom).toBe(new Date(2026, 11, 11).toISOString());
    expect(periodRange('7d', now).dateFrom).toBe(new Date(2026, 11, 5).toISOString());
    const range = periodRange('fechas', now, '2026-12-01', '2026-12-03');
    expect(range.dateFrom).toBe(new Date(2026, 11, 1).toISOString());
    expect(range.dateTo).toBe(new Date(2026, 11, 3, 23, 59, 59, 999).toISOString());
    expect(periodRange('fechas', now, 'nope', '')).toEqual({ dateFrom: undefined, dateTo: undefined });
  });
});
