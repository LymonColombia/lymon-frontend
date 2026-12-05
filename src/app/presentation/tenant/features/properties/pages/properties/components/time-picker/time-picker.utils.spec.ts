import { formatTime, fromParts, minuteSteps, nearestStep, normalizeTime, toParts } from './time-picker.utils';

describe('time parts', () => {
  it('splits and joins across noon and midnight', () => {
    expect(toParts('00:30')).toEqual({ hour: 12, minute: 30, pm: false });
    expect(toParts('12:00')).toEqual({ hour: 12, minute: 0, pm: true });
    expect(toParts('15:05')).toEqual({ hour: 3, minute: 5, pm: true });
    for (const t of ['00:30', '12:00', '15:05', '23:55']) expect(fromParts(toParts(t))).toBe(t);
  });

  it('lands an off-step minute on the closest step', () => {
    const steps = minuteSteps(5);
    expect(steps).toHaveLength(12);
    expect(steps[nearestStep(steps, 7)]).toBe(5);
    expect(steps[nearestStep(steps, 58)]).toBe(55);
    expect(minuteSteps(0)).toHaveLength(60);
  });
});

describe('normalizeTime', () => {
  it('drops seconds and rejects junk', () => {
    expect(normalizeTime('15:00:00')).toBe('15:00');
    expect(normalizeTime('')).toBeNull();
    expect(normalizeTime(null)).toBeNull();
    expect(normalizeTime('99:99')).toBeNull();
    expect(normalizeTime('24:00')).toBeNull();
  });
});

describe('formatTime', () => {
  it('reads in 12 hours', () => {
    expect(formatTime('00:00')).toBe('12:00 a. m.');
    expect(formatTime('12:30')).toBe('12:30 p. m.');
    expect(formatTime('15:00')).toBe('3:00 p. m.');
  });
});
