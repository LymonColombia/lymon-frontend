import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { CrmGuestNote, CrmGuestNoteCategory } from '@/domain/tenant/crm/crm-guest.model';
import { ButtonComponent } from '@/presentation/shared/components/button/button';
import { UiDialogComponent } from '@/presentation/shared/ui/ui-dialog/ui-dialog';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';
import { NoteRowComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/note-row/note-row';
import { NoteSkeletonComponent } from '@/presentation/tenant/features/crm/pages/guest-profile/components/note-skeleton/note-skeleton';
import {
  NOTE_CATEGORIES,
  NOTE_MAX_LENGTH,
  noteCategory,
} from '@/presentation/tenant/features/crm/pages/guest-profile/note-categories';

type NoteFilter = CrmGuestNoteCategory | 'all';

const PREVIEW_LENGTH = 60;
const SKELETON_NOTES = [0, 1, 2];
/** How long the "saved" line and the new note's tint stay. */
const SAVED_FEEDBACK_MS = 3000;
const SAVE_ERROR = 'No se pudo guardar la nota. Inténtalo de nuevo.';

/** Notas: write one, then the history (pinned first), filterable by type; each note can be pinned, edited or deleted. */
@Component({
  selector: 'app-notes-tab',
  standalone: true,
  imports: [ButtonComponent, UiDialogComponent, NoteRowComponent, NoteSkeletonComponent],
  templateUrl: './notes-tab.html',
  styleUrls: ['../../../../styles/crm-ui.css', './notes-tab.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotesTabComponent {
  readonly state = inject(GuestProfileStateService);
  /** Focus the composer when the tab opens from "Nueva nota". */
  readonly autofocus = input(false);
  private readonly composer = viewChild<ElementRef<HTMLTextAreaElement>>('composer');

  readonly categories = NOTE_CATEGORIES;
  readonly maxLength = NOTE_MAX_LENGTH;
  readonly skeletonNotes = SKELETON_NOTES;

  readonly draft = signal('');
  readonly draftCategory = signal<CrmGuestNoteCategory>('general');
  readonly isSaving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly saved = signal(false);
  /** Ids that existed before the last save; the one not in it is the new note. */
  private readonly idsBeforeSave = signal<ReadonlySet<string> | null>(null);
  private savedTimer?: ReturnType<typeof setTimeout>;
  readonly filter = signal<NoteFilter>('all');

  readonly editing = signal<CrmGuestNote | null>(null);
  readonly editText = signal('');
  readonly editCategory = signal<CrmGuestNoteCategory>('general');
  readonly isUpdating = signal(false);
  readonly editError = signal<string | null>(null);

  readonly deleting = signal<CrmGuestNote | null>(null);
  readonly isDeleting = signal(false);
  readonly deleteError = signal<string | null>(null);

  readonly placeholder = computed(() => noteCategory(this.draftCategory()).placeholder);

  readonly filterChips = computed(() => {
    const notes = this.state.notes();
    return [
      { id: 'all' as NoteFilter, label: 'Todas', count: notes.length },
      ...NOTE_CATEGORIES.map((c) => ({
        id: c.id as NoteFilter,
        label: c.label,
        count: notes.filter((n) => n.type === c.id).length,
      })),
    ];
  });

  readonly shownNotes = computed(() => {
    const f = this.filter();
    const notes = f === 'all' ? this.state.notes() : this.state.notes().filter((n) => n.type === f);
    // pinned notes stay on top; the rest keep the newest-first order they arrive in
    return [...notes].sort((a, b) => Number(b.status === 'pinned') - Number(a.status === 'pinned'));
  });

  readonly freshId = computed(() => {
    const before = this.idsBeforeSave();
    return before ? (this.state.notes().find((n) => !before.has(n.id))?.id ?? null) : null;
  });

  readonly deletePreview = computed(() => {
    const text = this.deleting()?.note ?? '';
    return text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH)}…` : text;
  });

  constructor() {
    afterNextRender(() => {
      if (this.autofocus()) this.composer()?.nativeElement.focus();
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.savedTimer));
  }

  onDraft(value: string): void {
    this.draft.set(value.slice(0, NOTE_MAX_LENGTH));
    this.saveError.set(null);
    this.saved.set(false);
  }

  save(): void {
    const note = this.draft().trim();
    if (!note) {
      this.saveError.set('Escribe la nota antes de guardarla.');
      return;
    }
    this.isSaving.set(true);
    this.saveError.set(null);
    const before = new Set(this.state.notes().map((n) => n.id));
    this.state.createNote({ note, type: this.draftCategory(), status: 'not_pinned' }).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.draft.set('');
        this.draftCategory.set('general');
        this.flagSaved(before);
      },
      error: () => {
        this.isSaving.set(false);
        this.saveError.set(SAVE_ERROR);
      },
    });
  }

  private flagSaved(before: ReadonlySet<string>): void {
    this.filter.set('all');
    this.idsBeforeSave.set(before);
    this.saved.set(true);
    clearTimeout(this.savedTimer);
    this.savedTimer = setTimeout(() => {
      this.saved.set(false);
      this.idsBeforeSave.set(null);
    }, SAVED_FEEDBACK_MS);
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
    this.state.updateNote(note.id, { note: text, type: this.editCategory() }).subscribe({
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
    this.state.deleteNote(note.id).subscribe({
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
