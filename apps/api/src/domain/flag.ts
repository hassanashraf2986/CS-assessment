import { Decimal } from 'decimal.js';
import type { ReferenceRange } from './clinical-config.js';
import type { Comparator } from './values.js';

/** How a result compares with its reference range. */
export interface Flag {
  level: 'NORMAL' | 'ABNORMAL' | 'CRITICAL';
  direction: 'LOW' | 'HIGH' | null;
}

/**
 * Flags one exact number, using the rules written in reference_ranges.json.
 * Critical is checked first. Both critical limits and both normal limits are inclusive.
 *
 * @param value - The value in the range's own unit, not rounded.
 * @param range - The reference range for this test.
 * @returns The flag and, unless normal, whether the value is low or high.
 */
export function flagNumber(value: Decimal, range: ReferenceRange): Flag {
  const { normal, critical } = range;
  if (critical.low && value.lte(critical.low)) return { level: 'CRITICAL', direction: 'LOW' };
  if (critical.high && value.gte(critical.high)) return { level: 'CRITICAL', direction: 'HIGH' };
  if (normal.low && value.lt(normal.low)) return { level: 'ABNORMAL', direction: 'LOW' };
  if (normal.high && value.gt(normal.high)) return { level: 'ABNORMAL', direction: 'HIGH' };
  return { level: 'NORMAL', direction: null };
}

/**
 * Lists every flag a reading could have. "6.5" has one. "<5.0" has several, because the true
 * value could be anywhere below 5.0.
 *
 * @param comparator - The sign before the number, if any.
 * @param value - The number in the range's own unit.
 * @param range - The reference range for this test.
 * @returns Each possible flag once.
 */
export function possibleFlags(
  comparator: Comparator | null,
  value: Decimal,
  range: ReferenceRange,
): Flag[] {
  if (comparator === null) return [flagNumber(value, range)];

  const limits = [range.critical.low, range.normal.low, range.normal.high, range.critical.high]
    .filter((limit) => limit !== null)
    .concat(value, new Decimal(0));
  const above = comparator.startsWith('>');
  const inside = (point: Decimal): boolean => {
    if (point.eq(value)) return comparator.endsWith('=');
    return above ? point.gt(value) : point.lt(value) && point.gte(0);
  };

  // The flag can only change at a limit. Testing each limit, a point between each pair of
  // limits, and one point beyond the last therefore covers every possible value.
  const sorted = [...limits].sort((a, b) => a.cmp(b));
  const between = sorted.slice(1).map((limit, index) => limit.plus(sorted[index] ?? limit).div(2));
  const beyond = (sorted.at(-1) ?? value).plus(1);

  const found = new Map<string, Flag>();
  for (const point of [...sorted, ...between, beyond].filter(inside)) {
    const flag = flagNumber(point, range);
    found.set(`${flag.level}-${flag.direction}`, flag);
  }
  return [...found.values()];
}
