import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  bootstrapEnvelope,
  bootstrapPencil,
  bootstrapPinAngle,
  bootstrapPinAngleFill,
  bootstrapPlusLg,
  bootstrapStar,
  bootstrapStarFill,
  bootstrapTrash,
} from '@ng-icons/bootstrap-icons';

import { CrmGuestEmail, CrmGuestNote, CrmGuestNoteCategory } from '@/domain/tenant/crm/crm-guest.model';
import { ButtonComponent } from '@/presentation/shared/components/button/button';
import { UiDialogComponent } from '@/presentation/shared/ui/ui-dialog/ui-dialog';
import { BOOKING_STATUS_META, StayStatus, StayStatusTone, range, starsOf } from '@/presentation/tenant/features/crm/guest-stays';
import {
  ActivityEvent,
  ActivityKind,
  activityPlace,
  eventWhen,
  groupByDay,
} from '@/presentation/tenant/features/crm/pages/guest-profile/guest-activity';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';
import { NOTE_CATEGORIES, NOTE_MAX_LENGTH } from '@/presentation/tenant/features/crm/pages/guest-profile/note-categories';
import { ActivityNodeComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/activity-node/activity-node';
import { EmailComposerComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/email-composer/email-composer';
import { NoteComposerComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/note-composer/note-composer';

/** The timeline's filter, as it reads in the URL (?tipo=). */
export type ActivityFilter = 'todo' | 'notas' | 'correos' | 'reservas' | 'resenas';
export type ActivityComposer = 'note' | 'email';

const FILTERS: readonly { id: ActivityFilter; label: string; kind: ActivityKind | null }[] = [
  { id: 'todo', label: 'Todo', kind: null },
  { id: 'notas', label: 'Notas', kind: 'note' },
  { id: 'correos', label: 'Correos', kind: 'email' },
  { id: 'reservas', label: 'Reservas', kind: 'booking' },
  { id: 'resenas', label: 'Reseñas', kind: 'review' },
];

export const isActivityFilter = (value: unknown): value is ActivityFilter =>
  typeof value === 'string' && FILTERS.some((f) => f.id === value);

const EMPTY_BY_FILTER: Record<ActivityFilter, string> = {
  todo: 'Todavía no hay actividad con este huésped. Aquí verás notas, correos, reservas y reseñas en cuanto ocurran.',
  notas: 'Todavía no hay notas sobre este huésped.',
  correos: 'Aún no hay correos con este huésped.',
  reservas: 'Todavía no tiene reservas.',
  resenas: 'Este huésped no ha publicado reseñas.',
};

const EMAIL_STATUS: Record<string, { label: string; tone: StayStatusTone | 'bad' }> = {
  sent: { label: 'Enviado', tone: 'ok' },
  failed: { label: 'Fallido', tone: 'bad' },
};
const EMAIL_PENDING = { label: 'Pendiente', tone: 'wait' as const };

/** Long timelines show this many events, then expand in place. */
const PAGE = 20;
const PREVIEW_LENGTH = 60;
const SKELETON_EVENTS = range(4);
/** How long the new note keeps its tint. */
const FRESH_MS = 3000;

/** Actividad: notes, emails, bookings and reviews on one timeline, filtered by kind; notes are written, pinned, edited and deleted here. */
@Component({
  selector: 'app-activity-tab',
  standalone: true,
  imports: [NgIcon, ButtonComponent, UiDialogComponent, ActivityNodeComponent, NoteComposerComponent, EmailComposerComponent],
  providers: [
    provideIcons({
      bootstrapEnvelope,
      bootstrapPencil,
      bootstrapPinAngle,
      bootstrapPinAngleFill,
      bootstrapPlusLg,
      bootstrapStar,
      bootstrapStarFill,
      bootstrapTrash,
    }),
  ],
  templateUrl: './activity-tab.html',
  styleUrls: ['../../../../styles/crm-ui.css', './activity-tab.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityTabComponent {
  readonly state = inject(GuestProfileStateService);
  private readonly destroyRef = inject(DestroyRef);
  readonly filter = input<ActivityFilter>('todo');
  readonly composer = input<ActivityComposer | null>(null);
  readonly filterChange = output<ActivityFilter>();
  readonly composerChange = output<ActivityComposer | null>();

  readonly categories = NOTE_CATEGORIES;
  readonly maxLength = NOTE_MAX_LENGTH;
  readonly skeletonEvents = SKELETON_EVENTS;
  readonly isExpanded = signal(false);
  /** Note ids from before the last save; the note not among them is the new one, once the list reloads. */
  private readonly idsBeforeSave = signal<ReadonlySet<string> | null>(null);
  readonly freshId = computed(() => {
    const before = this.idsBeforeSave();
    return before ? (this.state.notes().find((n) => !before.has(n.id))?.id ?? null) : null;
  });
  private freshTimer?: ReturnType<typeof setTimeout>;

  readonly editing = signal<CrmGuestNote | null>(null);
  readonly editText = signal('');
  readonly editCategory = signal<CrmGuestNoteCategory>('general');
  readonly isUpdating = signal(false);
  readonly editError = signal<string | null>(null);

  readonly deleting = signal<CrmGuestNote | null>(null);
  readonly isDeleting = signal(false);
  readonly deleteError = signal<string | null>(null);

  readonly chips = computed(() => {
    const events = this.state.activity();
    return FILTERS.map((f) => ({ ...f, count: f.kind ? events.filter((e) => e.kind === f.kind).length : events.length }));
  });

  readonly filtered = computed(() => {
    const kind = FILTERS.find((f) => f.id === this.filter())?.kind ?? null;
    return kind ? this.state.activity().filter((e) => e.kind === kind) : this.state.activity();
  });

  readonly days = computed(() => groupByDay(this.isExpanded() ? this.filtered() : this.filtered().slice(0, PAGE)));
  readonly hiddenCount = computed(() => Math.max(0, this.filtered().length - PAGE));
  readonly emptyText = computed(() => EMPTY_BY_FILTER[this.filter()]);

  /** Sources that failed to load, said once above the timeline instead of leaving silent gaps. */
  readonly errors = computed(() =>
    [this.state.bookingsError(), this.state.emailsError(), this.state.ratingsError()].filter((e): e is string => !!e),
  );

  readonly deletePreview = computed(() => {
    const text = this.deleting()?.note ?? '';
    return text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH)}…` : text;
  });

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.freshTimer));
  }

  setFilter(filter: ActivityFilter): void {
    this.isExpanded.set(false);
    this.filterChange.emit(filter);
  }

  /** The new note shows on top, tinted for a moment; the filter opens up so it cannot hide. */
  onNoteSaved(before: ReadonlySet<string>): void {
    this.composerChange.emit(null);
    if (this.filter() !== 'todo' && this.filter() !== 'notas') this.setFilter('todo');
    this.idsBeforeSave.set(before);
    clearTimeout(this.freshTimer);
    this.freshTimer = setTimeout(() => this.idsBeforeSave.set(null), FRESH_MS);
  }

  author(event: ActivityEvent): string {
    const name = event.note ? this.state.authorOf(event.note) : null;
    if (name === 'ti') return 'Tú';
    return name ?? 'Equipo';
  }

  when(event: ActivityEvent): string {
    return eventWhen(event, true);
  }

  place(event: ActivityEvent): string {
    return activityPlace(event);
  }

  emailStatus(email: CrmGuestEmail): { label: string; tone: StayStatusTone | 'bad' } {
    return EMAIL_STATUS[email.status] ?? EMAIL_PENDING;
  }

  /** Only a booking that never became a stay says so on its "created" line. */
  bookingWord(event: ActivityEvent): Pick<StayStatus, 'label' | 'tone'> | null {
    const status = event.booking?.status;
    return event.icon === 'created' && (status === 'CANCELLED' || status === 'NO_SHOW') ? BOOKING_STATUS_META[status] : null;
  }

  stars(rate: number): boolean[] {
    return starsOf(rate);
  }

  openEdit(note: CrmGuestNote): void {
    this.editing.set(note);
    this.editText.set(note.note);
    this.editCategory.set(note.type);
    this.editError.set(null);
  }

  closeEdit(): void {
    this.editing.set(null);
    this.editError.set(null);
  }

  onEditText(value: string): void {
    this.editText.set(value.slice(0, NOTE_MAX_LENGTH));
  }

  saveEdit(): void {
    const note = this.editing();
    const text = this.editText().trim();
    if (!note) return;
    if (!text) {
      this.editError.set('Escribe la nota antes de guardarla.');
      return;
    }
    this.isUpdating.set(true);
    this.editError.set(null);
    this.state
      .updateNote(note.id, { note: text, type: this.editCategory() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
      next: () => {
        this.isUpdating.set(false);
        this.closeEdit();
      },
      error: () => {
        this.isUpdating.set(false);
        this.editError.set('No se pudo actualizar la nota. Inténtalo de nuevo.');
      },
    });
  }

  openDelete(note: CrmGuestNote): void {
    this.deleting.set(note);
    this.deleteError.set(null);
  }

  closeDelete(): void {
    this.deleting.set(null);
    this.deleteError.set(null);
  }

  confirmDelete(): void {
    const note = this.deleting();
    if (!note) return;
    this.isDeleting.set(true);
    this.deleteError.set(null);
    this.state
      .deleteNote(note.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
      next: () => {
        this.isDeleting.set(false);
        this.closeDelete();
      },
      error: () => {
        this.isDeleting.set(false);
        this.deleteError.set('No se pudo eliminar la nota. Inténtalo de nuevo.');
      },
    });
  }
}
