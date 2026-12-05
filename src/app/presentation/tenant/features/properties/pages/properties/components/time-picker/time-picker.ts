import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  forwardRef,
  inject,
  input,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { UiButtonComponent } from '@/presentation/shared/ui/ui-button/ui-button';
import { HOURS, PERIODS, PM_INDEX, formatTime, fromParts, minuteSteps, nearestStep, normalizeTime, toParts } from './time-picker.utils';

export type TimeWheel = 'hour' | 'minute' | 'period';

/** Row height of a wheel, in px; the CSS uses the same 40px. */
const ROW = 40;
/** Room the panel needs below or beside the field before it flips. */
const PANEL_ROOM = 340;
const PANEL_WIDTH = 272;
const FALLBACK_TIME = '12:00';
const WHEEL_ORDER: readonly TimeWheel[] = ['hour', 'minute', 'period'];
/** Pointer travel, in px, that turns a press into a drag instead of a click. */
const DRAG_SLOP = 4;
/** How far a released drag keeps coasting: velocity (px/ms) times this, in ms. */
const COAST_MS = 120;
/** The coast never carries a wheel further than this many rows past where the hand left it. */
const MAX_COAST_ROWS = 3;

interface WheelDrag {
  wheel: TimeWheel;
  /** Touch and pens scroll the wheel natively; only a mouse is carried by hand. */
  mouse: boolean;
  el: HTMLElement;
  startY: number;
  startTop: number;
  lastY: number;
  lastT: number;
  velocity: number;
  moved: boolean;
}

/**
 * Time field for reactive forms ("HH:mm"). The button opens a panel with three wheels (hour,
 * minutes, a. m. or p. m.) that snap to a centre band; nothing changes until Guardar. Wheels
 * scroll, drag with the mouse like a finger on a phone (touch scrolls natively), take clicks,
 * and answer arrows, Home, End and Enter; Escape cancels.
 */
@Component({
  selector: 'app-time-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiButtonComponent],
  templateUrl: './time-picker.html',
  styleUrl: './time-picker.css',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => TimePickerComponent), multi: true }],
  host: { '(document:click)': 'onDocumentClick($event)' },
})
export class TimePickerComponent implements ControlValueAccessor {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  /** The three wheel columns, in WHEELS order. */
  private readonly cols = viewChildren<ElementRef<HTMLElement>>('col');
  /** The hidden native selects that carry focus, one per wheel, in WHEELS order. */
  private readonly picks = viewChildren<ElementRef<HTMLSelectElement>>('pick');

  /** Id of the button, for the label's `for`. */
  readonly inputId = input.required<string>();
  /** Title of the panel; the field's label reads best. */
  readonly heading = input('Elige la hora');
  readonly step = input(5);
  readonly placeholder = input('Elige una hora');
  readonly invalid = input(false);
  /** Where the wheels start while the field is empty, so a host does not scroll from midnight. */
  readonly suggest = input<string | null>(null);

  protected readonly value = signal<string | null>(null);
  protected readonly open = signal(false);
  protected readonly disabled = signal(false);
  protected readonly above = signal(false);
  protected readonly alignEnd = signal(false);
  protected readonly dragging = signal<TimeWheel | null>(null);
  private drag: WheelDrag | null = null;

  protected readonly hours = HOURS.map((h) => String(h).padStart(2, '0'));
  protected readonly minutes = computed(() => minuteSteps(this.step()));
  protected readonly minuteLabels = computed(() => this.minutes().map((m) => String(m).padStart(2, '0')));

  protected readonly hourIdx = signal(0);
  protected readonly minuteIdx = signal(0);
  protected readonly periodIdx = signal(0);

  /** What the template draws, one entry per wheel. */
  protected readonly wheels = computed(() => [
    { key: 'hour' as const, label: 'Hora', items: this.hours, index: this.hourIdx() },
    { key: 'minute' as const, label: 'Minutos', items: this.minuteLabels(), index: this.minuteIdx() },
    { key: 'period' as const, label: 'a. m. o p. m.', items: PERIODS, index: this.periodIdx() },
  ]);

  protected readonly label = computed(() => {
    const v = this.value();
    return v ? formatTime(v) : '';
  });
  protected readonly panelId = computed(() => `${this.inputId()}-panel`);

  private onChange: (value: string | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  writeValue(value: unknown): void {
    this.value.set(normalizeTime(value));
  }

  registerOnChange(fn: (value: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  protected toggle(): void {
    if (this.open()) this.cancel();
    else this.show();
  }

  /** The wheel settles on whatever row sits in the band. */
  protected onScroll(wheel: TimeWheel, event: Event): void {
    const el = event.currentTarget as HTMLElement;
    const index = Math.min(Math.max(Math.round(el.scrollTop / ROW), 0), this.lengthOf(wheel) - 1);
    this.indexOf(wheel).set(index);
  }

  /** A screen reader or a mobile picker may set the select directly. */
  protected onSelectChange(wheel: TimeWheel, event: Event): void {
    this.pick(wheel, Number((event.target as HTMLSelectElement).value));
  }

  /**
   * A press on a wheel. A mouse is captured and drags the wheel by hand; touch and pens scroll it
   * natively with the same snap, and are only watched so a tap can pick its row on release.
   */
  protected onPointerDown(wheel: TimeWheel, event: PointerEvent): void {
    const mouse = event.pointerType === 'mouse';
    const el = this.colOf(wheel);
    if (!el || (mouse && event.button !== 0)) return;
    if (mouse) {
      event.preventDefault();
      el.setPointerCapture(event.pointerId);
    }
    this.selectOf(wheel)?.focus({ preventScroll: true });
    this.drag = {
      wheel,
      mouse,
      el,
      startY: event.clientY,
      startTop: el.scrollTop,
      lastY: event.clientY,
      lastT: event.timeStamp,
      velocity: 0,
      moved: false,
    };
  }

  protected onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) return;
    const travel = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(travel) < DRAG_SLOP) return;
    if (!drag.moved) {
      drag.moved = true;
      if (!drag.mouse) return;
      // snapping fights a hand-held wheel; it comes back on release
      this.dragging.set(drag.wheel);
    }
    if (!drag.mouse) return;
    const dt = Math.max(event.timeStamp - drag.lastT, 1);
    drag.velocity = (event.clientY - drag.lastY) / dt;
    drag.lastY = event.clientY;
    drag.lastT = event.timeStamp;
    drag.el.scrollTop = drag.startTop - travel;
  }

  protected onPointerUp(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    if (drag.el.hasPointerCapture(event.pointerId)) drag.el.releasePointerCapture(event.pointerId);
    if (!drag.moved) {
      // a tap: the row under the pointer
      const top = drag.el.getBoundingClientRect().top;
      const offset = event.clientY - top + drag.el.scrollTop - Number.parseFloat(getComputedStyle(drag.el).paddingTop);
      this.pick(drag.wheel, Math.floor(offset / ROW));
      return;
    }
    if (!drag.mouse) return;
    this.dragging.set(null);
    const coast = Math.min(Math.max(-drag.velocity * COAST_MS, -MAX_COAST_ROWS * ROW), MAX_COAST_ROWS * ROW);
    this.pick(drag.wheel, Math.round((drag.el.scrollTop + coast) / ROW));
  }

  /** The browser took the touch for a native scroll; the scroll handler follows the wheel. */
  protected onPointerCancel(): void {
    this.drag = null;
    this.dragging.set(null);
  }

  protected pick(wheel: TimeWheel, index: number, smooth = true): void {
    const clamped = Math.min(Math.max(index, 0), this.lengthOf(wheel) - 1);
    this.indexOf(wheel).set(clamped);
    const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.colOf(wheel)?.scrollTo({ top: clamped * ROW, behavior: smooth && !reduce ? 'smooth' : 'auto' });
  }

  protected onWheelKeydown(wheel: TimeWheel, event: KeyboardEvent): void {
    const index = this.indexOf(wheel)();
    switch (event.key) {
      case 'ArrowDown':
        this.pick(wheel, index + 1);
        break;
      case 'ArrowUp':
        this.pick(wheel, index - 1);
        break;
      case 'Home':
        this.pick(wheel, 0);
        break;
      case 'End':
        this.pick(wheel, this.lengthOf(wheel) - 1);
        break;
      case 'Enter':
        this.save();
        break;
      case ' ':
        // the native select would open its own list
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  protected onPanelKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    this.cancel();
  }

  protected save(): void {
    const time = fromParts({
      hour: HOURS[this.hourIdx()],
      minute: this.minutes()[this.minuteIdx()],
      pm: this.periodIdx() === PM_INDEX,
    });
    this.value.set(time);
    this.onChange(time);
    this.close(true);
  }

  protected cancel(): void {
    this.close(true);
  }

  protected onDocumentClick(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close(false);
  }

  private show(): void {
    if (this.disabled()) return;
    const parts = toParts(this.value() ?? this.suggest() ?? FALLBACK_TIME);
    this.hourIdx.set(HOURS.indexOf(parts.hour));
    this.minuteIdx.set(nearestStep(this.minutes(), parts.minute));
    this.periodIdx.set(parts.pm ? PM_INDEX : 0);
    this.place();
    this.open.set(true);
    // once the wheels exist, park each on its row and hand the keyboard to the hours
    requestAnimationFrame(() => {
      this.pick('hour', this.hourIdx(), false);
      this.pick('minute', this.minuteIdx(), false);
      this.pick('period', this.periodIdx(), false);
      this.selectOf('hour')?.focus({ preventScroll: true });
    });
  }

  private close(refocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    this.onTouched();
    if (refocus) this.trigger().nativeElement.focus();
  }

  /** Opens upward or to the left when the scroll area (a drawer body, or the window) has no room. */
  private place(): void {
    const rect = this.host.nativeElement.getBoundingClientRect();
    const area = this.scrollArea()?.getBoundingClientRect() ?? {
      bottom: window.innerHeight,
      right: window.innerWidth,
    };
    this.above.set(area.bottom - rect.bottom < PANEL_ROOM && rect.top > PANEL_ROOM);
    this.alignEnd.set(area.right - rect.left < PANEL_WIDTH);
  }

  private scrollArea(): HTMLElement | null {
    let parent = this.host.nativeElement.parentElement;
    while (parent) {
      const overflow = getComputedStyle(parent).overflowY;
      if (overflow === 'auto' || overflow === 'scroll') return parent;
      parent = parent.parentElement;
    }
    return null;
  }

  private indexOf(wheel: TimeWheel) {
    return { hour: this.hourIdx, minute: this.minuteIdx, period: this.periodIdx }[wheel];
  }

  private lengthOf(wheel: TimeWheel): number {
    return { hour: this.hours.length, minute: this.minutes().length, period: PERIODS.length }[wheel];
  }

  private colOf(wheel: TimeWheel): HTMLElement | undefined {
    return this.cols()[WHEEL_ORDER.indexOf(wheel)]?.nativeElement;
  }

  private selectOf(wheel: TimeWheel): HTMLSelectElement | undefined {
    return this.picks()[WHEEL_ORDER.indexOf(wheel)]?.nativeElement;
  }
}
