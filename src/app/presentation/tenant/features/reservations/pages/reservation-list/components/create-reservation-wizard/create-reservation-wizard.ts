import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, map, of, switchMap } from 'rxjs';

import { Unit } from '@/domain/shared/property/property.model';
import { ROOM_MESSAGES } from '@/domain/shared/property/room.constants';
import { GetPropertiesUseCase } from '@/domain/shared/property/use-cases/get-properties.use-case';
import { GetUnitsUseCase } from '@/domain/shared/property/use-cases/get-units.use-case';
import { CreateReservationUseCase } from '@/domain/shared/reservation/use-cases/create-reservation.use-case';
import { CreateTenantGuestUseCase } from '@/domain/tenant/tenant-guest/use-cases/create-tenant-guest.use-case';
import { FindTenantGuestByIdNumberUseCase } from '@/domain/tenant/tenant-guest/use-cases/find-tenant-guest-by-id-number.use-case';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { UiDrawerComponent } from '@/presentation/shared/ui/ui-drawer/ui-drawer';
import { UiIconComponent } from '@/presentation/shared/ui/ui-icon/ui-icon';
import { UiTextFieldComponent } from '@/presentation/shared/ui/ui-text-field/ui-text-field';
import {
  Companion,
  DOC_TYPES,
  DocType,
  EMPTY_FORM,
  ReservationErrors,
  ReservationForm,
  STEPS,
  buildNotes,
  dayLong,
  docKey,
  docTypeOf,
  fmtDoc,
  initials,
  money,
  nightsBetween,
  plural,
  validateStep,
} from './create-reservation-wizard.utils';

const MAX_PAX = 12;

/** "Nueva reserva" side panel: guest by document, stay, then a summary. */
@Component({
  selector: 'app-create-reservation-wizard',
  imports: [UiButtonComponent, UiDrawerComponent, UiIconComponent, UiTextFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './create-reservation-wizard.html',
  styleUrls: ['../../../../styles/reservation-panel.css', './create-reservation-wizard.css'],
})
export class CreateReservationWizardComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly createTenantGuestUseCase = inject(CreateTenantGuestUseCase);
  private readonly createReservationUseCase = inject(CreateReservationUseCase);
  private readonly getPropertiesUseCase = inject(GetPropertiesUseCase);
  private readonly getUnitsUseCase = inject(GetUnitsUseCase);
  private readonly findTenantGuestByIdNumberUseCase = inject(FindTenantGuestByIdNumberUseCase);

  readonly closeWizard = output<void>();
  readonly reservationCreated = output<void>();

  protected readonly docTypes = DOC_TYPES;
  protected readonly step = signal(0);
  protected readonly form = signal<ReservationForm>({ ...EMPTY_FORM });
  protected readonly tried = signal<ReadonlySet<number>>(new Set());
  protected readonly looking = signal(false);
  protected readonly lookupError = signal('');
  protected readonly saving = signal(false);
  protected readonly saveError = signal('');

  protected readonly properties = signal<{ id: string; name: string }[]>([]);
  protected readonly units = signal<Unit[]>([]);
  protected readonly unitsLoading = signal(false);

  protected readonly today = new Date().toLocaleDateString('en-CA');
  private nextCompId = 1;

  protected readonly lastStep = computed(() => this.step() === STEPS.length - 1);
  protected readonly progress = computed(() => (this.step() + 1) / STEPS.length);
  protected readonly subtitle = computed(() => `Paso ${this.step() + 1} de ${STEPS.length} · ${STEPS[this.step()]}`);

  protected readonly docType = computed(() => docTypeOf(this.form().docType));
  protected readonly found = computed(() => this.form().looked && !!this.form().guestId);
  protected readonly isNew = computed(() => this.form().looked && !this.form().guestId);
  protected readonly guestInitials = computed(() => initials(this.form().guest));
  protected readonly guestDoc = computed(() => `${this.docType().label} ${fmtDoc(this.form().docType, this.form().doc)}`);

  protected readonly unit = computed(() => this.units().find((u) => u.id === this.form().unitId) ?? null);
  protected readonly property = computed(() => this.properties().find((p) => p.id === this.form().propertyId) ?? null);
  protected readonly nights = computed(() => nightsBetween(this.form().checkIn, this.form().checkOut));
  protected readonly pax = computed(() => 1 + this.form().companions.length);

  protected readonly unitOptions = computed(() =>
    this.units().map((u) => ({
      id: u.id,
      label: u.name || ROOM_MESSAGES.unnamedRoom,
      meta: [
        u.maxGuests ? `Hasta ${plural(u.maxGuests, 'persona', 'personas')}` : '',
        u.pricePerNight ? `${money(u.pricePerNight)} por noche` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    })),
  );

  protected readonly stayLine = computed(() =>
    this.nights() >= 1 ? plural(this.nights(), 'noche', 'noches') : 'Elige las fechas de check-in y check-out.',
  );

  protected readonly paxLine = computed(() => {
    const max = this.unit()?.maxGuests;
    const total = `${plural(this.pax(), 'persona', 'personas')} en total`;
    return max ? `${total} · máx. ${max}` : total;
  });

  /** Errors only show for a step the person already tried to leave. */
  protected readonly errors = computed<ReservationErrors>(() => {
    const shown: ReservationErrors = {};
    for (const s of this.tried())
      Object.assign(shown, validateStep(s, this.form(), this.today, this.unit()?.maxGuests ?? null));
    return shown;
  });

  protected readonly rows = computed(() => {
    const f = this.form();
    const minors = f.companions.filter((c) => c.minor).length;
    const rows = [
      { k: 'Huésped', v: `${f.guest.trim() || '—'}${f.guestId ? '' : ' · nuevo'}` },
      { k: 'Documento', v: this.guestDoc() },
      {
        k: 'Habitación',
        v: [this.unit()?.name, this.properties().length > 1 ? this.property()?.name : ''].filter(Boolean).join(' · ') || '—',
      },
      {
        k: 'Personas',
        v: [plural(this.pax(), 'persona', 'personas'), minors ? plural(minors, 'menor', 'menores') : '']
          .filter(Boolean)
          .join(' · '),
      },
    ];
    if (f.companions.length)
      rows.push({ k: 'Acompañantes', v: f.companions.map((c) => c.name.trim() || 'Sin nombre').join(', ') });
    rows.push(
      { k: 'Contacto', v: [f.email.trim(), f.phone.trim()].filter(Boolean).join(' · ') || '—' },
      { k: 'Canal', v: 'LyHost · reserva directa' },
    );
    const rate = this.unit()?.pricePerNight;
    if (rate) rows.push({ k: 'Total', v: `${money(rate * this.nights())} · ${plural(this.nights(), 'noche', 'noches')}` });
    return rows;
  });

  protected readonly dayLong = dayLong;

  ngOnInit(): void {
    this.getPropertiesUseCase
      .execute()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (props) => {
          this.properties.set(props.map((p) => ({ id: p.id || '', name: p.name || 'Propiedad sin nombre' })));
          if (props.length === 1) this.pickProperty(props[0].id);
        },
        error: () => this.saveError.set('No pudimos cargar tus propiedades. Cierra y vuelve a intentarlo.'),
      });
  }

  protected set<K extends keyof ReservationForm>(key: K, value: ReservationForm[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  /** Changing the document forgets the previous lookup. */
  protected setDoc(patch: { doc?: string; docType?: DocType }): void {
    this.lookupError.set('');
    this.form.update((f) => ({ ...f, ...patch, looked: false, guestId: '', guest: '', email: '', phone: '' }));
  }

  protected lookup(): void {
    this.tried.update((t) => new Set(t).add(0));
    const f = this.form();
    if (validateStep(0, { ...f, looked: false }, this.today, null).doc || this.looking()) return;

    this.looking.set(true);
    this.lookupError.set('');
    this.findTenantGuestByIdNumberUseCase
      .execute(docKey(f.doc))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (guest) => {
          this.looking.set(false);
          this.form.update((cur) => ({
            ...cur,
            looked: true,
            guestId: guest?.id ?? '',
            guest: guest ? guest.fullName || guest.name || '' : '',
            email: guest ? guest.primaryEmail || guest.email || '' : '',
          }));
          // Found: go on to the stay right away; new: stay here to register them,
          // with the fresh name and e-mail fields quiet until the next Continuar.
          if (guest) this.step.set(1);
          else this.tried.set(new Set());
        },
        error: () => {
          this.looking.set(false);
          this.lookupError.set('No pudimos buscar el documento. Revisa tu conexión y vuelve a intentarlo.');
        },
      });
  }

  protected changeGuest(): void {
    this.step.set(0);
  }

  protected pickProperty(propertyId: string): void {
    this.form.update((f) => ({ ...f, propertyId, unitId: '' }));
    this.units.set([]);
    if (!propertyId) return;

    this.unitsLoading.set(true);
    this.getUnitsUseCase
      .execute(propertyId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.unitsLoading.set(false);
          this.units.set(list);
          if (list.length === 1) this.set('unitId', list[0].id);
        },
        error: () => this.unitsLoading.set(false),
      });
  }

  protected pickCheckIn(checkIn: string): void {
    this.form.update((f) => ({ ...f, checkIn, checkOut: f.checkOut && f.checkOut <= checkIn ? '' : f.checkOut }));
  }

  protected addCompanion(): void {
    if (this.pax() >= MAX_PAX) return;
    const c: Companion = { id: this.nextCompId++, name: '', docType: 'CC', doc: '', minor: false };
    this.set('companions', [...this.form().companions, c]);
  }

  protected setCompanion(id: number, patch: Partial<Companion>): void {
    this.set(
      'companions',
      this.form().companions.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, ...patch };
        // A minor's document is usually a tarjeta de identidad.
        if (patch.minor && c.docType === 'CC') next.docType = 'TI';
        return next;
      }),
    );
  }

  protected removeCompanion(id: number): void {
    this.set('companions', this.form().companions.filter((c) => c.id !== id));
  }

  protected compDocType = (c: Companion) => docTypeOf(c.docType);
  protected compError = (id: number) => this.errors()[`comp_${id}`] ?? '';

  protected readonly maxPax = MAX_PAX;

  protected back(): void {
    if (this.step() > 0) this.step.update((s) => s - 1);
  }

  protected next(): void {
    const step = this.step();
    const f = this.form();
    // The first Continuar on the guest step looks the document up, as in the design.
    if (step === 0 && !f.looked) {
      this.lookup();
      return;
    }
    this.tried.update((t) => new Set(t).add(step));
    if (Object.keys(validateStep(step, f, this.today, this.unit()?.maxGuests ?? null)).length) return;

    if (this.lastStep()) this.submit();
    else this.step.update((s) => s + 1);
  }

  /** Enter in a text field moves on, like the button. */
  protected onEnter(event: Event): void {
    event.preventDefault();
    this.next();
  }

  protected onClose(): void {
    this.closeWizard.emit();
  }

  /** New guests are registered only now, so closing the panel early leaves no stray guest. */
  private submit(): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.saveError.set('');
    const f = this.form();

    const guestId$: Observable<string> = f.guestId
      ? of(f.guestId)
      : this.createTenantGuestUseCase
          .execute({
            fullName: f.guest.trim(),
            primaryEmail: f.email.trim(),
            idNumber: docKey(f.doc),
            documentType: f.docType,
            phone: f.phone,
          })
          .pipe(
            map((res) => {
              // Keep it: if the reservation fails, a retry must not register them twice.
              this.set('guestId', res.guestId);
              return res.guestId;
            }),
          );

    guestId$
      .pipe(
        switchMap((guestId) =>
          this.createReservationUseCase.execute({
            propertyId: f.propertyId,
            unitId: f.unitId,
            guestId,
            checkIn: f.checkIn,
            checkOut: f.checkOut,
            guestsCount: this.pax(),
            source: 'MANUAL',
            notes: buildNotes(f),
          }),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.reservationCreated.emit();
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.saveError.set(this.messageOf(err));
        },
      });
  }

  private messageOf(err: unknown): string {
    const e = err as { error?: { message?: string | string[] }; message?: string } | null;
    const msg = e?.error?.message;
    return (Array.isArray(msg) ? msg[0] : msg) || 'No pudimos crear la reserva. Revisa los datos y vuelve a intentarlo.';
  }
}
