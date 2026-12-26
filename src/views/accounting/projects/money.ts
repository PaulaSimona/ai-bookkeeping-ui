// The Projects reports' money (J1c-3a, R-J1C-6): the server's two-decimal
// string, shown as it is — digits grouped by thousands and a dollar sign, a
// minus kept as a minus. Never turned into a number, never rounded, never
// added up in the browser. A value that is not a plain decimal is shown as
// sent.
const DECIMAL = /^(-)?(\d+)(?:\.(\d+))?$/;

export const formatMoney = (value: string | null | undefined): string => {
  if (value == null) return '';
  const match = DECIMAL.exec(value.trim());
  if (!match) return value;
  const [, minus = '', whole, fraction = ''] = match;
  const grouped = whole.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cents = fraction.length >= 2 ? fraction : fraction.padEnd(2, '0');
  const zero = /^0+$/.test(whole) && /^0*$/.test(fraction);
  return `${minus && !zero ? '-' : ''}$${grouped}.${cents}`;
};
