const NUMBER = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

/** `3 noches`, `1 noche` */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** `$ 68.080.000` */
export function money(value: number): string {
  return `$ ${NUMBER.format(Math.round(value))}`;
}
