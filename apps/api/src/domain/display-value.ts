import type { Decimal } from 'decimal.js';
import type { ReferenceRange } from './clinical-config.js';
import { possibleFlags } from './flag.js';
import type { Comparator } from './values.js';

const NORMAL_DECIMALS = 2;

/**
 * Rounds a converted value for display, without letting it look like a different flag.
 * Glucose of 2.504 is abnormal, but rounded to 2.5 it would look critical. In that case more
 * digits are kept.
 *
 * @param comparator - The sign before the number, if any.
 * @param value - The exact value.
 * @param range - The reference range for this test.
 * @returns Text for the screen, such as "2.33" or ">300".
 */
export function toDisplayValue(
  comparator: Comparator | null,
  value: Decimal,
  range: ReferenceRange,
): string {
  const describe = (number: Decimal): string =>
    JSON.stringify(possibleFlags(comparator, number, range));
  let decimals = NORMAL_DECIMALS;
  while (decimals < value.decimalPlaces()) {
    if (describe(value.toDecimalPlaces(decimals)) === describe(value)) break;
    decimals += 1;
  }
  return `${comparator ?? ''}${value.toDecimalPlaces(decimals).toFixed()}`;
}
