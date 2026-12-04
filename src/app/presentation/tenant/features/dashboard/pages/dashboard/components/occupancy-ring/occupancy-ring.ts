import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const FULL = 100;

/**
 * Tonight's occupancy as a ring that draws itself in on load. Decorative: the figure and its
 * label sit next to it in the page, so assistive tech skips the drawing.
 */
@Component({
  selector: 'app-occupancy-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 80 80" aria-hidden="true" focusable="false">
      <circle class="track" cx="40" cy="40" r="34" pathLength="100" />
      <circle class="arc" [class.empty]="value() <= 0" cx="40" cy="40" r="34" pathLength="100" [style.stroke-dashoffset]="offset()" />
    </svg>
    <b class="value">{{ value() }}<small>%</small></b>
  `,
  styleUrl: './occupancy-ring.css',
  host: { 'aria-hidden': 'true' },
})
export class OccupancyRingComponent {
  /** 0 to 100. */
  readonly value = input(0);

  protected readonly offset = computed(() => FULL - Math.min(FULL, Math.max(0, this.value())));
}
