import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

let nextId = 0;

/**
 * Labelled text input of the LyHost UI kit: `[(value)]` for the text, `error`
 * for the message under it (also sets `aria-invalid`), `hint` for help text.
 */
@Component({
  selector: 'app-ui-text-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-text-field.html',
  styleUrl: './ui-text-field.css',
})
export class UiTextFieldComponent {
  readonly value = model('');
  readonly label = input.required<string>();
  readonly type = input<'text' | 'email' | 'password' | 'tel' | 'number'>('text');
  readonly placeholder = input('');
  readonly hint = input('');
  readonly error = input('');
  readonly autocomplete = input('off');
  readonly inputmode = input<string | null>(null);

  protected readonly id = `ui-text-field-${nextId++}`;

  protected onInput(event: Event): void {
    this.value.set((event.target as HTMLInputElement).value);
  }
}
