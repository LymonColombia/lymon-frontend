import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CheckInDialogComponent } from './check-in-dialog';
import type { CheckInTraveler } from '@/domain/shared/reservation/reservation.model';

interface Row {
  name: string;
  docType: 'CC' | 'CE' | 'PA' | 'TI';
  doc: string;
  country: string;
  minor: boolean;
}

/** Protected members reached through a cast: the template is overridden away. */
interface Internals {
  rows: { (): Row[] };
  tried: { (): boolean };
  set(i: number, patch: Partial<Row>): void;
  submit(): void;
}

const PAYER = 'Ana López';
const NOTES = 'Acompañantes: Luis Gómez (CC 1234567); Mia Gómez · menor\nCuna';

describe('CheckInDialogComponent', () => {
  let fixture: ComponentFixture<CheckInDialogComponent>;
  let emitted: CheckInTraveler[][];

  const setup = (inputs: { guestsCount: number; notes?: string; busy?: boolean }) => {
    fixture = TestBed.createComponent(CheckInDialogComponent);
    fixture.componentRef.setInput('guestName', PAYER);
    fixture.componentRef.setInput('guestsCount', inputs.guestsCount);
    fixture.componentRef.setInput('notes', inputs.notes ?? '');
    fixture.componentRef.setInput('busy', inputs.busy ?? false);
    emitted = [];
    fixture.componentInstance.confirmed.subscribe((t) => emitted.push(t));
    fixture.detectChanges();
    return fixture.componentInstance as unknown as Internals;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [CheckInDialogComponent] });
    TestBed.overrideComponent(CheckInDialogComponent, { set: { template: '', imports: [] } });
  });

  describe('rows', () => {
    it('should put the payer first with an empty document, then the companions from notes', () => {
      const c = setup({ guestsCount: 3, notes: NOTES });

      expect(c.rows().map((r) => [r.name, r.docType, r.doc, r.minor])).toEqual([
        [PAYER, 'CC', '', false],
        ['Luis Gómez', 'CC', '1234567', false],
        ['Mia Gómez', 'TI', '', true],
      ]);
    });

    it('should cap companions at guestsCount - 1', () => {
      const c = setup({ guestsCount: 2, notes: NOTES });

      expect(c.rows().map((r) => r.name)).toEqual([PAYER, 'Luis Gómez']);
    });

    it('should only have the payer when notes have no companions', () => {
      const c = setup({ guestsCount: 3, notes: 'Cuna' });

      expect(c.rows()).toHaveLength(1);
    });

    it('should only have the payer when guestsCount is 1', () => {
      const c = setup({ guestsCount: 1, notes: NOTES });

      expect(c.rows()).toHaveLength(1);
    });
  });

  describe('submit()', () => {
    it('should not emit while the payer document is empty', () => {
      const c = setup({ guestsCount: 1 });

      c.submit();

      expect(emitted).toEqual([]);
      expect(c.tried()).toBe(true);
    });

    it('should not emit when a companion name is empty', () => {
      const c = setup({ guestsCount: 2, notes: NOTES });
      c.set(0, { doc: '1020448315' });
      c.set(1, { name: '   ' });

      c.submit();

      expect(emitted).toEqual([]);
    });

    it('should not emit when a companion document is empty', () => {
      const c = setup({ guestsCount: 3, notes: NOTES });
      c.set(0, { doc: '1020448315' });

      c.submit();

      expect(emitted).toEqual([]);
    });

    it.each(['CE', 'PA'] as const)('should not emit for %s without a 2-letter country', (docType) => {
      const c = setup({ guestsCount: 1 });
      c.set(0, { doc: 'AB1234567', docType, country: 'USA' });

      c.submit();

      expect(emitted).toEqual([]);
    });

    it('should emit normalised travelers with CO nationality for CC/TI and uppercased country for CE/PA', () => {
      const c = setup({ guestsCount: 3, notes: 'Acompañantes: Luis Gómez (CC 1234567); Mia Gómez · menor' });
      c.set(0, { doc: '1.020.448-315' });
      c.set(1, { doc: '1.234.567', country: 'us' }); // country ignored for CC
      c.set(2, { doc: '99 88 77', docType: 'PA', country: ' us ' });

      c.submit();

      expect(emitted).toEqual([
        [
          { fullName: PAYER, documentType: 'CC', documentNumber: '1020448315', nationality: 'CO' },
          { fullName: 'Luis Gómez', documentType: 'CC', documentNumber: '1234567', nationality: 'CO' },
          { fullName: 'Mia Gómez', documentType: 'PA', documentNumber: '998877', nationality: 'US' },
        ],
      ]);
    });

    it('should emit TI travelers with nationality CO', () => {
      const c = setup({ guestsCount: 1 });
      c.set(0, { doc: '1012345678', docType: 'TI' });

      c.submit();

      expect(emitted[0][0]).toMatchObject({ documentType: 'TI', nationality: 'CO' });
    });

    it('should not emit while busy', () => {
      const c = setup({ guestsCount: 1, busy: true });
      c.set(0, { doc: '1020448315' });

      c.submit();

      expect(emitted).toEqual([]);
    });
  });
});
