import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** One month of a single-series column chart. */
export interface MonthBar {
  /** "dic", under the column. */
  label: string;
  /** "diciembre de 2026", for the tooltip and the table. */
  name: string;
  value: number;
  /** The value as it reads ("7", "$1,750,000"). */
  text: string;
}

/** A dashed reference across the plot, ended by its name and number (the average). */
export interface MonthBarsReference {
  name: string;
  value: number;
  text: string;
}

interface Tick {
  pct: number;
  text: string;
}

/** Gridlines the axis aims for; the step is rounded to 1, 2, 2.5 or 5 times a power of ten. */
const TARGET_TICKS = 4;
const MAX_NICE_STEP = 10;
const NICE_STEPS = [1, 2, 2.5, 5, MAX_NICE_STEP];

/** The step and top of an axis that holds `max` in about TARGET_TICKS clean steps; whole steps for counts. */
export function niceAxis(max: number, whole = false): { step: number; top: number } {
  if (max <= 0) return { step: 1, top: 1 };
  const rough = max / TARGET_TICKS;
  const power = 10 ** Math.floor(Math.log10(rough));
  const fits = (s: number): boolean => s * power >= rough && (!whole || Number.isInteger(s * power));
  const step = (NICE_STEPS.find(fits) ?? MAX_NICE_STEP) * power;
  return { step, top: Math.ceil(max / step) * step };
}

/**
 * Columns by month: thin bars from one baseline, clean ticks on hairline gridlines, a value on each cap
 * when asked, and the exact figure on hover; a hidden table says the same for screen readers.
 */
@Component({
  selector: 'app-month-bars',
  standalone: true,
  templateUrl: './month-bars.html',
  styleUrl: './month-bars.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MonthBarsComponent {
  readonly bars = input.required<readonly MonthBar[]>();
  /** What the chart counts, for the hidden table's caption and header ("Noches"). */
  readonly measure = input.required<string>();
  /** Formats an axis tick ("4", "$1.2M"). */
  readonly tickText = input<(value: number) => string>((v) => String(v));
  /** Print the value on every column that has one; otherwise it shows on hover only. */
  readonly labelled = input(false);
  readonly reference = input<MonthBarsReference | null>(null);

  private readonly axis = computed(() => {
    const max = Math.max(0, ...this.bars().map((b) => b.value), this.reference()?.value ?? 0);
    return niceAxis(max, this.bars().every((b) => Number.isInteger(b.value)));
  });

  readonly ticks = computed<Tick[]>(() => {
    const { step, top } = this.axis();
    const fmt = this.tickText();
    return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => ({ pct: ((i * step) / top) * 100, text: fmt(i * step) }));
  });

  readonly columns = computed(() => {
    const { top } = this.axis();
    const fmt = this.tickText();
    return this.bars().map((b) => ({ ...b, pct: (b.value / top) * 100, cap: fmt(b.value) }));
  });

  readonly referencePct = computed(() => {
    const ref = this.reference();
    return ref ? (ref.value / this.axis().top) * 100 : null;
  });
}
