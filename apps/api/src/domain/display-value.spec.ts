import { Decimal } from 'decimal.js';
import { clinicalConfig } from '../../test/clinical-config.js';
import { toDisplayValue } from './display-value.js';

it.each([
  [null, '2.3313108', '2.33'],
  [null, '5.1', '5.1'],
  ['>', '300', '>300'],
  // Rounding to 2.50 would look critical, and to 5.90 would look normal.
  [null, '2.5012', '2.501'],
  [null, '5.9004', '5.9004'],
] as const)('shows %s%s as %s', (comparator, value, expected) => {
  const range = clinicalConfig.byCode.get('GLU')?.range;
  if (!range) throw new Error('No glucose range');
  expect(toDisplayValue(comparator, new Decimal(value), range)).toBe(expected);
});
