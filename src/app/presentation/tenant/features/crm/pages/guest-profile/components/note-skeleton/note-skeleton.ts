import { ChangeDetectionStrategy, Component } from '@angular/core';

/** A note's placeholder while the notes load, in the note row's own shape: category, two lines, date. */
@Component({
  selector: 'app-note-skeleton',
  standalone: true,
  template: `
    <div class="note-row" aria-hidden="true">
      <span class="skel pill w-80"></span>
      <span class="skel line w-full"></span>
      <span class="skel line w-half"></span>
      <span class="skel line sm w-120"></span>
    </div>
  `,
  styleUrls: ['../../../../styles/crm-ui.css', '../note-row/note-row.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoteSkeletonComponent {}
