import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { CrmGuestNoteCategory } from '@/domain/tenant/crm/crm-guest.model';
import { ButtonComponent } from '@/presentation/shared/components/button/button';
import { GuestProfileStateService } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-profile-state.service';
import {
  NOTE_CATEGORIES,
  NOTE_MAX_LENGTH,
  noteCategory,
} from '@/presentation/tenant/features/crm/pages/guest-profile/note-categories';

const SAVE_ERROR = 'No se pudo guardar la nota. Inténtalo de nuevo.';

/** Writes a note above the activity timeline; opens focused, since it only opens when asked for. */
@Component({
  selector: 'app-note-composer',
  standalone: true,
  imports: [ButtonComponent],
  templateUrl: './note-composer.html',
  styleUrls: ['../../../../styles/crm-ui.css', './note-composer.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoteComposerComponent {
  readonly state = inject(GuestProfileStateService);
  private readonly destroyRef = inject(DestroyRef);
  /** Emits the note ids that existed before the save, so the timeline can mark the new one. */
  readonly saved = output<ReadonlySet<string>>();
  readonly dismiss = output<void>();
  private readonly composer = viewChild<ElementRef<HTMLTextAreaElement>>('composer');

  readonly categories = NOTE_CATEGORIES;
  readonly maxLength = NOTE_MAX_LENGTH;

  readonly draft = signal('');
  readonly draftCategory = signal<CrmGuestNoteCategory>('general');
  readonly isSaving = signal(false);
  readonly saveError = signal<string | null>(null);

  readonly placeholder = computed(() => noteCategory(this.draftCategory()).placeholder);

  constructor() {
    afterNextRender(() => this.composer()?.nativeElement.focus());
  }

  onDraft(value: string): void {
    this.draft.set(value.slice(0, NOTE_MAX_LENGTH));
    this.saveError.set(null);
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
    this.state
      .createNote({ note, type: this.draftCategory(), status: 'not_pinned' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
      next: () => {
        this.isSaving.set(false);
        this.draft.set('');
        this.draftCategory.set('general');
        this.saved.emit(before);
      },
      error: () => {
        this.isSaving.set(false);
        this.saveError.set(SAVE_ERROR);
      },
    });
  }
}
