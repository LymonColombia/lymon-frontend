import { niceAxis } from './month-bars';

describe('niceAxis', () => {
  it('rounds the top up to a clean step', () => {
    expect(niceAxis(3_000_000)).toEqual({ step: 1_000_000, top: 3_000_000 });
    expect(niceAxis(7)).toEqual({ step: 2, top: 8 });
  });

  it('keeps whole steps for counts', () => {
    expect(niceAxis(9)).toEqual({ step: 2.5, top: 10 });
    expect(niceAxis(9, true)).toEqual({ step: 5, top: 10 });
  });

  it('draws an empty chart on a 0 to 1 axis', () => {
    expect(niceAxis(0)).toEqual({ step: 1, top: 1 });
  });
});
