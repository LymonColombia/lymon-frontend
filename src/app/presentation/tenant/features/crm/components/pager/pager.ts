import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { bootstrapChevronLeft, bootstrapChevronRight } from '@ng-icons/bootstrap-icons';

/** The CRM lists' footer: "1–10 de 23" and, when there is more than one page, previous and next. */
@Component({
  selector: 'app-crm-pager',
  standalone: true,
  imports: [NgIcon],
  providers: [provideIcons({ bootstrapChevronLeft, bootstrapChevronRight })],
  template: `
    <span class="muted line">{{ line() }}</span>
    @if (canPrev() || canNext()) {
      <div class="pager">
        <button type="button" class="iconbtn" aria-label="Página anterior" [disabled]="!canPrev()" (click)="prev.emit()">
          <ng-icon name="bootstrapChevronLeft" size="14px" aria-hidden="true"></ng-icon>
        </button>
        <button type="button" class="iconbtn" aria-label="Página siguiente" [disabled]="!canNext()" (click)="next.emit()">
          <ng-icon name="bootstrapChevronRight" size="14px" aria-hidden="true"></ng-icon>
        </button>
      </div>
    }
  `,
  styleUrls: ['../../styles/crm-ui.css'],
  styles: [
    `
      :host { display: flex; flex: 1; align-items: center; justify-content: space-between; gap: 12px; }
      .line { font-size: 13px; line-height: 18px; }
      .pager { display: flex; gap: 8px; }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CrmPagerComponent {
  readonly line = input.required<string>();
  readonly canPrev = input(false);
  readonly canNext = input(false);
  readonly prev = output<void>();
  readonly next = output<void>();
}
