import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  bootstrapBoxArrowInRight,
  bootstrapBoxArrowRight,
  bootstrapCalendarPlus,
  bootstrapEnvelope,
  bootstrapJournalText,
  bootstrapStar,
} from '@ng-icons/bootstrap-icons';

import { ActivityEvent } from '@/presentation/tenant/features/crm/pages/guest-profile/guest-activity';

const ICONS: Record<ActivityEvent['icon'], string> = {
  note: 'bootstrapJournalText',
  email: 'bootstrapEnvelope',
  created: 'bootstrapCalendarPlus',
  checkin: 'bootstrapBoxArrowInRight',
  checkout: 'bootstrapBoxArrowRight',
  review: 'bootstrapStar',
};

/** The round icon that marks an activity event, in the summary's recent list and on the timeline's rail. */
@Component({
  selector: 'app-activity-node',
  standalone: true,
  imports: [NgIcon],
  providers: [
    provideIcons({
      bootstrapBoxArrowInRight,
      bootstrapBoxArrowRight,
      bootstrapCalendarPlus,
      bootstrapEnvelope,
      bootstrapJournalText,
      bootstrapStar,
    }),
  ],
  template: `<ng-icon [name]="name()" size="14px" aria-hidden="true"></ng-icon>`,
  styleUrl: './activity-node.css',
  host: { '[class.note]': "icon() === 'note'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityNodeComponent {
  readonly icon = input.required<ActivityEvent['icon']>();
  readonly name = computed(() => ICONS[this.icon()]);
}
