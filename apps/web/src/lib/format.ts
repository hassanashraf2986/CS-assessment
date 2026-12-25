import type { LabCode, ResultDetail } from '@lrp/shared';

/** Lab names as staff know them. */
export const LAB_NAMES: Record<LabCode, string> = {
  LAB_A: 'Lab A',
  LAB_B: 'Lab B',
  LAB_C: 'Lab C',
};

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/London',
});

/**
 * Formats a calendar date with the month as a word, so that day and month cannot be confused.
 *
 * @param date - A date such as "2026-12-01". It has no time, so it never shifts by a day.
 * @returns Text such as "1 Dec 2026".
 */
export function formatDate(date: string): string {
  return dateFormat.format(new Date(`${date}T00:00:00Z`));
}

/**
 * Formats a moment in UK time.
 *
 * @param moment - An ISO 8601 date and time.
 * @returns Text such as "1 Dec 2026, 14:05".
 */
export function formatDateTime(moment: string): string {
  return dateTimeFormat.format(new Date(moment));
}

/**
 * Formats an NHS number in the standard 3-3-4 groups.
 *
 * @param nhsNumber - Ten digits.
 * @returns Text such as "999 000 0107".
 */
export function formatNhsNumber(nhsNumber: string): string {
  return nhsNumber.replace(/^(\d{3})(\d{3})(\d{4})$/u, '$1 $2 $3');
}

/**
 * Describes a reference range in words. The words match the rules in the API's flag code: both
 * normal limits are normal, and both critical limits are critical.
 *
 * @param range - The range that was used.
 * @param unit - The unit of the range.
 * @returns The normal and critical ranges.
 */
export function describeRange(
  range: ResultDetail['range'],
  unit: string,
): { normal: string; critical: string } {
  const { normalLow, normalHigh, criticalLow, criticalHigh } = range;
  let normal = 'Not set';
  if (normalLow && normalHigh) normal = `${normalLow} to ${normalHigh} ${unit}`;
  else if (normalHigh) normal = `${normalHigh} ${unit} or below`;
  else if (normalLow) normal = `${normalLow} ${unit} or above`;
  const critical = [
    criticalLow && `${criticalLow} ${unit} or below`,
    criticalHigh && `${criticalHigh} ${unit} or above`,
  ].filter(Boolean);
  return { normal, critical: critical.join(', or ') || 'Not set' };
}

/**
 * Adds the right word form to a number.
 *
 * @param count - How many.
 * @param singular - The word for one.
 * @param plural - The word for any other number.
 * @returns Text such as "1 record" or "3 records".
 */
export function countOf(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString('en-GB')} ${count === 1 ? singular : plural}`;
}
