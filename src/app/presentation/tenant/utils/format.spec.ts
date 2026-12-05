import { money, plural } from './format';

describe('format', () => {
  it('says a count with its word, singular only for one', () => {
    expect(plural(1, 'estadía', 'estadías')).toBe('1 estadía');
    expect(plural(0, 'estadía', 'estadías')).toBe('0 estadías');
    expect(plural(3, 'estadía', 'estadías')).toBe('3 estadías');
  });

  it('writes pesos rounded, with Colombian thousands', () => {
    expect(money(1_250_000)).toBe('$ 1.250.000');
    expect(money(999.6)).toBe('$ 1.000');
    expect(money(0)).toBe('$ 0');
  });
});
