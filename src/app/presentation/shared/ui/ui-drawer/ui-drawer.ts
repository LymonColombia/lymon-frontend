import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  input,
  model,
  viewChild,
} from '@angular/core';

import { UiIconButtonComponent } from '@/presentation/shared/ui/ui-icon-button/ui-icon-button';
import { UiIconComponent } from '@/presentation/shared/ui/ui-icon/ui-icon';

let nextId = 0;

/**
 * Side panel on top of the native `<dialog>`: focus trap, Escape and the inert
 * page behind it come from the browser. Project the body as content and the
 * buttons with `drawerActions`. `progress` (0 to 1) draws the step bar.
 */
@Component({
  selector: 'app-ui-drawer',
  imports: [UiIconButtonComponent, UiIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-drawer.html',
  styleUrl: './ui-drawer.css',
})
export class UiDrawerComponent {
  readonly open = model(false);
  readonly heading = input.required<string>();
  /** Small line under the heading, e.g. "Paso 1 de 4 · Datos". */
  readonly subtitle = input('');
  /** Fraction of the steps done, 0 to 1; `null` hides the bar. */
  readonly progress = input<number | null>(null);

  protected readonly titleId = `ui-drawer-title-${nextId++}`;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const el = this.dialog().nativeElement;
      if (this.open() && !el.open) el.showModal();
      else if (!this.open() && el.open) el.close();
    });
  }

  /** Fires for Escape and `close()` alike, so the model never goes stale. */
  protected onClose(): void {
    this.open.set(false);
  }

  protected onBackdropPointerDown(event: PointerEvent): void {
    if (event.target === event.currentTarget) this.open.set(false);
  }
}
