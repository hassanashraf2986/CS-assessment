import { Decimal } from 'decimal.js';
import { clinicalConfig } from '../../test/clinical-config.js';
import { flagNumber, possibleFlags } from './flag.js';

function rangeFor(code: string) {
  const test = clinicalConfig.byCode.get(code);
  if (!test) throw new Error(`No test ${code}`);
  return test.range;
}

describe('flagNumber', () => {
  it.each([
    ['K', '2.5', 'CRITICAL', 'LOW'],
    ['K', '2.51', 'ABNORMAL', 'LOW'],
    ['K', '3.49', 'ABNORMAL', 'LOW'],
    ['K', '3.5', 'NORMAL', null],
    ['K', '5.3', 'NORMAL', null],
    ['K', '5.31', 'ABNORMAL', 'HIGH'],
    ['K', '6.49', 'ABNORMAL', 'HIGH'],
    ['K', '6.5', 'CRITICAL', 'HIGH'],
    // These tests have limits missing on purpose.
    ['CREA', '1', 'ABNORMAL', 'LOW'],
    ['CRP', '0', 'NORMAL', null],
    ['TSH', '100', 'ABNORMAL', 'HIGH'],
  ])('%s of %s is %s', (code, value, level, direction) => {
    expect(flagNumber(new Decimal(value), rangeFor(code))).toEqual({ level, direction });
  });
});

describe('possibleFlags', () => {
  it.each([
    ['TSH', '<', '0.1', ['ABNORMAL']],
    ['CRP', '>', '300', ['CRITICAL']],
    ['CRP', '<', '5', ['NORMAL']],
    ['CRP', '>', '299', ['ABNORMAL', 'CRITICAL']],
    ['K', '<', '5.0', ['ABNORMAL', 'CRITICAL', 'NORMAL']],
    ['K', '>=', '6.5', ['CRITICAL']],
    ['K', '<=', '2.5', ['CRITICAL']],
  ] as const)('%s of %s%s could be %j', (code, comparator, value, expected) => {
    const flags = possibleFlags(comparator, new Decimal(value), rangeFor(code));
    expect(flags.map((flag) => flag.level).sort()).toEqual(expected);
  });
});
