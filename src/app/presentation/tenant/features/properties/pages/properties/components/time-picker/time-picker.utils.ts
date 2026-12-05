/** A time as the wheels hold it: hour 1 to 12, minute 0 to 59, and the half of the day. */
export interface TimeParts {
  hour: number;
  minute: number;
  pm: boolean;
}

/** Labels of the period wheel, in order: a. m. first, so its index 1 is p. m. */
export const PERIODS = ['a. m.', 'p. m.'] as const;
export const PM_INDEX = 1;

export const HOURS: readonly number[] = Array.from({ length: 12 }, (_, i) => i + 1);

/** Minutes every `step` across the hour: 0, 5, 10… */
export function minuteSteps(step: number): number[] {
  const safe = Number.isFinite(step) && step >= 1 ? Math.floor(step) : 1;
  return Array.from({ length: Math.ceil(60 / safe) }, (_, i) => i * safe);
}

/** Keeps "HH:mm" from values like "15:00:00"; anything else becomes null. */
export function normalizeTime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(value);
  return match ? `${match[1]}:${match[2]}` : null;
}

/** Expects a value `normalizeTime` let through. */
export function toParts(value: string): TimeParts {
  const [h, m] = value.split(':').map(Number);
  return { hour: h % 12 || 12, minute: m, pm: h >= 12 };
}

export function fromParts({ hour, minute, pm }: TimeParts): string {
  const h = (hour % 12) + (pm ? 12 : 0);
  return `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Index of the step closest to `minute`, so 14:07 lands on 05 with a 5-minute wheel. */
export function nearestStep(steps: readonly number[], minute: number): number {
  let best = 0;
  steps.forEach((s, i) => {
    if (Math.abs(s - minute) < Math.abs(steps[best] - minute)) best = i;
  });
  return best;
}

/** "15:00" → "3:00 p. m.", the way hosts in Colombia read times. */
export function formatTime(value: string): string {
  const { hour, minute, pm } = toParts(value);
  return `${hour}:${String(minute).padStart(2, '0')} ${PERIODS[pm ? PM_INDEX : 0]}`;
}
