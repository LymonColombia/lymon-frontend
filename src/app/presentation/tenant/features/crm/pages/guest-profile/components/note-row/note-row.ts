import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { bootstrapPencil, bootstrapPinAngle, bootstrapPinAngleFill, bootstrapTrash } from '@ng-icons/bootstrap-icons';

import { CrmGuestNote } from '@/domain/tenant/crm/crm-guest.model';
import { formatShortDate } from '@/presentation/tenant/features/crm/guest-stays';
import { noteCategory } from '@/presentation/tenant/features/crm/pages/guest-profile/note-categories';

/** One note: its category, the text, who wrote it and when; optionally with pin, edit and delete. */
@Component({
  selector: 'app-note-row',
  standalone: true,
  imports: [NgIcon],
  providers: [provideIcons({ bootstrapPencil, bootstrapPinAngle, bootstrapPinAngleFill, bootstrapTrash })],
  templateUrl: './note-row.html',
  styleUrls: ['../../../../styles/crm-ui.css', './note-row.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoteRowComponent {
  readonly note = input.required<CrmGuestNote>();
  readonly withActions = input(false);
  /** Who wrote it, already resolved; null leaves the author out. */
  readonly author = input<string | null>(null);
  /** Marks the note just saved so the eye finds it. */
  readonly fresh = input(false);

  readonly pin = output<void>();
  readonly edit = output<void>();
  readonly remove = output<void>();

  readonly category = computed(() => noteCategory(this.note().type));
  readonly isPinned = computed(() => this.note().status === 'pinned');
  readonly meta = computed(() => {
    const date = formatShortDate(this.note().createdAt);
    const author = this.author();
    return author ? `${date}, por ${author}` : date;
  });
}
