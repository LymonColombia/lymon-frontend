import { ChangeDetectionStrategy, Component, OnInit, computed, input, output, signal } from '@angular/core';

import type { CheckInTraveler } from '@/domain/shared/reservation/reservation.model';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { UiDialogComponent } from '@/presentation/shared/ui/ui-dialog/ui-dialog';
import { UiTextFieldComponent } from '@/presentation/shared/ui/ui-text-field/ui-text-field';
import {
  DOC_TYPES,
  DocType,
  docKey,
  parseCompanions,
} from '../create-reservation-wizard/create-reservation-wizard.utils';

interface TravelerRow {
  name: string;
  docType: DocType;
  doc: string;
  /** ISO code; only asked for foreign documents (CE, PA). */
  country: string;
  minor: boolean;
}

const FOREIGN: ReadonlySet<DocType> = new Set(['CE', 'PA']);

const docError = (minor: boolean) =>
  minor ? 'Tarjeta de identidad o registro civil.' : 'Escribe el número de documento.';

/**
 * Check-in of a reservation with companions: the document of each person staying.
 * The API turns every traveler except the payer into a guest linked to the reservation.
 */
@Component({
  selector: 'app-check-in-dialog',
  imports: [UiButtonComponent, UiDialogComponent, UiTextFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './check-in-dialog.html',
  styleUrls: ['../../../../styles/reservation-panel.css', './check-in-dialog.css'],
})
export class CheckInDialogComponent implements OnInit {
  readonly guestName = input.required<string>();
  readonly guestsCount = input.required<number>();
  readonly notes = input('');
  readonly busy = input(false);
  readonly error = input('');

  readonly confirmed = output<CheckInTraveler[]>();
  readonly closed = output<void>();

  protected readonly docTypes = DOC_TYPES;
  protected readonly rows = signal<TravelerRow[]>([]);
  protected readonly tried = signal(false);

  /** Payer first; companions as many as the reservation has room for. */
  ngOnInit(): void {
    const companions = parseCompanions(this.notes()).slice(0, Math.max(0, this.guestsCount() - 1));
    this.rows.set([
      { name: this.guestName(), docType: 'CC', doc: '', country: 'CO', minor: false },
      ...companions.map((c) => ({ ...c, country: 'CO' })),
    ]);
  }

  protected readonly errors = computed(() =>
    this.rows().map((r) => ({
      name: r.name.trim() ? '' : 'Escribe el nombre.',
      doc: docKey(r.doc).length >= 4 ? '' : docError(r.minor),
      country: !this.isForeign(r) || /^[A-Za-z]{2}$/.test(r.country.trim()) ? '' : 'Código de 2 letras, como US.',
    })),
  );

  protected title(i: number): string {
    return i === 0 ? 'Titular' : `Acompañante ${i}`;
  }

  protected isForeign(r: TravelerRow): boolean {
    return FOREIGN.has(r.docType);
  }

  protected set(i: number, patch: Partial<TravelerRow>): void {
    this.rows.update((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  protected submit(): void {
    this.tried.set(true);
    if (this.busy() || this.errors().some((e) => e.name || e.doc || e.country)) return;
    this.confirmed.emit(
      this.rows().map((r) => ({
        fullName: r.name.trim(),
        documentType: r.docType,
        documentNumber: docKey(r.doc),
        nationality: this.isForeign(r) ? r.country.trim().toUpperCase() : 'CO',
      })),
    );
  }
}
