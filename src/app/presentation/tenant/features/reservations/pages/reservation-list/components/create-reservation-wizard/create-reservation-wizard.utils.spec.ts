import {
  EMPTY_FORM,
  ReservationForm,
  buildNotes,
  docKey,
  fmtDoc,
  nightsBetween,
  parseCompanions,
  validateStep,
} from './create-reservation-wizard.utils';

const TODAY = '2026-12-11';

const form = (patch: Partial<ReservationForm> = {}): ReservationForm => ({ ...EMPTY_FORM, ...patch });

describe('create-reservation-wizard utils', () => {
  describe('docKey() / fmtDoc()', () => {
    it('should strip dots, spaces and dashes from the document', () => {
      expect(docKey('1.020 448-315')).toBe('1020448315');
    });

    it('should group digits by thousands for non-passport documents', () => {
      expect(fmtDoc('CC', '1020448315')).toBe('1.020.448.315');
    });

    it('should keep passports as typed (trimmed)', () => {
      expect(fmtDoc('PA', ' AB1234567 ')).toBe('AB1234567');
    });
  });

  describe('nightsBetween()', () => {
    it('should count whole nights between two dates', () => {
      expect(nightsBetween('2026-12-15', '2026-12-18')).toBe(3);
    });

    it('should return 0 when a date is missing', () => {
      expect(nightsBetween('', '2026-12-18')).toBe(0);
      expect(nightsBetween('2026-12-15', '')).toBe(0);
    });

    it('should return a negative number when check-out is before check-in', () => {
      expect(nightsBetween('2026-12-18', '2026-12-15')).toBe(-3);
    });
  });

  describe('validateStep()', () => {
    it('should require the document on step 0', () => {
      expect(validateStep(0, form(), TODAY, null).doc).toBe('Escribe el número de documento.');
    });

    it('should flag an incomplete document', () => {
      expect(validateStep(0, form({ doc: '123' }), TODAY, null).doc).toBe('Revisa el número: está incompleto.');
    });

    it('should reject documents with invalid characters', () => {
      expect(validateStep(0, form({ doc: '12345$%' }), TODAY, null).doc).toBe('Usa solo letras y números, hasta 15.');
    });

    it('should return no errors for a valid document of an unlooked guest', () => {
      expect(validateStep(0, form({ doc: '1020448315' }), TODAY, null)).toEqual({});
    });

    it('should require name and email for a new guest', () => {
      const errors = validateStep(0, form({ doc: '1020448315', looked: true, guest: 'Ana' }), TODAY, null);

      expect(errors.guest).toBe('Escribe nombre y apellido.');
      expect(errors.email).toBe('Escribe el correo: ahí le llega la confirmación.');
    });

    it('should reject a malformed email for a new guest', () => {
      const errors = validateStep(
        0,
        form({ doc: '1020448315', looked: true, guest: 'Ana Gómez', email: 'ana@' }),
        TODAY,
        null,
      );

      expect(errors).toEqual({ email: 'Revisa el correo.' });
    });

    it('should not ask for name or email when the guest was found', () => {
      expect(validateStep(0, form({ doc: '1020448315', looked: true, guestId: 'g-1' }), TODAY, null)).toEqual({});
    });

    it('should require dates and a unit on step 1', () => {
      const errors = validateStep(1, form(), TODAY, null);

      expect(errors.date).toBe('Elige la fecha de check-in.');
      expect(errors.unit).toBe('Elige una habitación.');
    });

    it('should reject a check-in in the past', () => {
      const errors = validateStep(1, form({ checkIn: '2026-12-10', checkOut: '2026-12-12', unitId: 'u' }), TODAY, null);

      expect(errors.date).toBe('El check-in no puede ser antes de hoy.');
    });

    it('should reject a check-out that is not after the check-in', () => {
      const errors = validateStep(1, form({ checkIn: '2026-12-15', checkOut: '2026-12-15', unitId: 'u' }), TODAY, null);

      expect(errors.date).toBe('El check-out debe ser al menos un día después del check-in.');
    });

    it('should flag more people than the unit allows', () => {
      const companions = [
        { id: 1, name: 'A B', docType: 'CC' as const, doc: '', minor: false },
        { id: 2, name: 'C D', docType: 'CC' as const, doc: '', minor: false },
      ];
      const errors = validateStep(
        1,
        form({ checkIn: '2026-12-15', checkOut: '2026-12-16', unitId: 'u', companions }),
        TODAY,
        2,
      );

      expect(errors.pax).toContain('hasta 2 personas');
    });

    it('should flag a companion without a name', () => {
      const companions = [{ id: 7, name: '  ', docType: 'CC' as const, doc: '', minor: false }];
      const errors = validateStep(
        1,
        form({ checkIn: '2026-12-15', checkOut: '2026-12-16', unitId: 'u', companions }),
        TODAY,
        null,
      );

      expect(errors['comp_7']).toBe('Escribe el nombre del acompañante.');
    });

    it('should return no errors for a valid stay', () => {
      expect(validateStep(1, form({ checkIn: '2026-12-15', checkOut: '2026-12-16', unitId: 'u' }), TODAY, 4)).toEqual({});
    });
  });

  describe('buildNotes()', () => {
    it('should return undefined when there are no companions and no notes', () => {
      expect(buildNotes(form())).toBeUndefined();
    });

    it('should return only the trimmed notes when there are no companions', () => {
      expect(buildNotes(form({ notes: '  Llegada tardía ' }))).toBe('Llegada tardía');
    });

    it('should list companions with document and minor flag before the notes', () => {
      const companions = [
        { id: 1, name: ' Luis Gómez ', docType: 'CC' as const, doc: '1.234.567', minor: false },
        { id: 2, name: 'Mia Gómez', docType: 'TI' as const, doc: '', minor: true },
      ];

      expect(buildNotes(form({ companions, notes: 'Cuna' }))).toBe(
        'Acompañantes: Luis Gómez (CC 1234567); Mia Gómez · menor\nCuna',
      );
    });
  });

  describe('parseCompanions()', () => {
    const comp = (patch: Partial<ReservationForm['companions'][number]>) => ({
      id: 1, name: 'X', docType: 'CC' as const, doc: '', minor: false, ...patch,
    });

    it('should return [] when there is no companions line', () => {
      expect(parseCompanions('Llegada tardía')).toEqual([]);
      expect(parseCompanions('')).toEqual([]);
    });

    it('should round-trip a companion with document', () => {
      const notes = buildNotes(form({ companions: [comp({ name: 'Luis Gómez', docType: 'CE', doc: '912.345' })] }))!;

      expect(parseCompanions(notes)).toEqual([{ name: 'Luis Gómez', docType: 'CE', doc: '912345', minor: false }]);
    });

    it('should default a companion without document to CC', () => {
      const notes = buildNotes(form({ companions: [comp({ name: 'Luis Gómez' })] }))!;

      expect(parseCompanions(notes)).toEqual([{ name: 'Luis Gómez', docType: 'CC', doc: '', minor: false }]);
    });

    it('should default minors without document to TI', () => {
      const notes = buildNotes(form({ companions: [comp({ name: 'Mia Gómez', docType: 'TI', minor: true })] }))!;

      expect(parseCompanions(notes)).toEqual([{ name: 'Mia Gómez', docType: 'TI', doc: '', minor: true }]);
    });

    it('should keep the document of a minor', () => {
      const notes = buildNotes(form({ companions: [comp({ name: 'Mia Gómez', docType: 'TI', doc: '1012345678', minor: true })] }))!;

      expect(parseCompanions(notes)).toEqual([{ name: 'Mia Gómez', docType: 'TI', doc: '1012345678', minor: true }]);
    });

    it('should round-trip multiple companions and ignore extra free-text lines', () => {
      const notes = buildNotes(
        form({
          companions: [
            comp({ id: 1, name: 'Luis Gómez', doc: '1234567' }),
            comp({ id: 2, name: 'Mia Gómez', docType: 'TI', minor: true }),
            comp({ id: 3, name: 'John Smith', docType: 'PA', doc: 'AB1234567' }),
          ],
          notes: 'Cuna\nLlegada tardía',
        }),
      )!;

      expect(parseCompanions(notes)).toEqual([
        { name: 'Luis Gómez', docType: 'CC', doc: '1234567', minor: false },
        { name: 'Mia Gómez', docType: 'TI', doc: '', minor: true },
        { name: 'John Smith', docType: 'PA', doc: 'AB1234567', minor: false },
      ]);
    });

    it('should find the companions line when it is not the first line', () => {
      expect(parseCompanions('Cuna\nAcompañantes: Luis Gómez (CC 1234567)')).toEqual([
        { name: 'Luis Gómez', docType: 'CC', doc: '1234567', minor: false },
      ]);
    });

    it('should keep parentheses in the name when they are not a valid document', () => {
      expect(parseCompanions('Acompañantes: Luis (el tío)')).toEqual([
        { name: 'Luis (el tío)', docType: 'CC', doc: '', minor: false },
      ]);
    });

    it('should skip empty entries', () => {
      expect(parseCompanions('Acompañantes: ; Luis Gómez')).toEqual([
        { name: 'Luis Gómez', docType: 'CC', doc: '', minor: false },
      ]);
    });
  });
});
