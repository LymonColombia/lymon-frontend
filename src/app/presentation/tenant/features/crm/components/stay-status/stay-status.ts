import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { StayStatus } from '@/presentation/tenant/features/crm/guest-stays';

/** Where a guest is today (in house, arriving, past or without stays), as a word in its tone. */
@Component({
  selector: 'app-stay-status',
  standalone: true,
  template: `<span [class]="'st ' + status().tone">{{ status().label }}</span>`,
  styleUrls: ['../../styles/crm-ui.css'],
  styles: [':host { display: inline-flex; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StayStatusComponent {
  readonly status = input.required<StayStatus>();
}
