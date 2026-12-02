import { ChangeDetectionStrategy, Component, booleanAttribute, input, model } from '@angular/core';

/** On/off switch with a title and an optional line under it. `[(checked)]`. */
@Component({
  selector: 'app-ui-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-switch.html',
  styleUrl: './ui-switch.css',
})
export class UiSwitchComponent {
  readonly checked = model(false);
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly disabled = input(false, { transform: booleanAttribute });

  protected onChange(event: Event): void {
    this.checked.set((event.target as HTMLInputElement).checked);
  }
}
