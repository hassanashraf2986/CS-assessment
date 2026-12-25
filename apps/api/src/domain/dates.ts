import { tidy } from './text.js';

/** The order in which a lab writes day, month and year. */
export type DateOrder = 'DMY' | 'MDY' | 'YMD';

/** Result of reading a date. OTHER_ORDER means it only makes sense with day and month swapped. */
export type DateReading =
  | { ok: true; date: string }
  | { ok: false; problem: 'MISSING' | 'FORMAT' | 'IMPOSSIBLE' | 'OTHER_ORDER' };

const SLASH_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/u;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;
const ISO_TIMESTAMP =
  /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/u;

/** Returns an ISO date, or null if the day does not exist (for example 31 November). */
function buildDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const exists =
    year >= 1800 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  return exists ? date.toISOString().slice(0, 10) : null;
}

/**
 * Reads a date strictly in one lab's order. It never guesses a different order.
 *
 * @param text - The date as sent.
 * @param order - The order this lab uses.
 * @returns An ISO 8601 date (YYYY-MM-DD), or what is wrong.
 */
export function readDate(text: string | null, order: DateOrder): DateReading {
  const value = tidy(text ?? '');
  if (value === '') return { ok: false, problem: 'MISSING' };

  if (order === 'YMD') {
    const match = ISO_DATE.exec(value);
    if (!match) return { ok: false, problem: 'FORMAT' };
    const date = buildDate(Number(match[1]), Number(match[2]), Number(match[3]));
    return date ? { ok: true, date } : { ok: false, problem: 'IMPOSSIBLE' };
  }

  const match = SLASH_DATE.exec(value);
  if (!match) return { ok: false, problem: 'FORMAT' };
  const [first, second, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const dayFirst = buildDate(year, second, first);
  const monthFirst = buildDate(year, first, second);
  const expected = order === 'DMY' ? dayFirst : monthFirst;
  if (expected) return { ok: true, date: expected };
  return { ok: false, problem: (dayFirst ?? monthFirst) ? 'OTHER_ORDER' : 'IMPOSSIBLE' };
}

/**
 * Reports whether a date could be read as two different days, such as 03/04/2026.
 *
 * @param text - The date as sent.
 * @returns True if both readings exist and are different.
 */
export function isAmbiguousDate(text: string | null): boolean {
  const dayFirst = readDate(text, 'DMY');
  const monthFirst = readDate(text, 'MDY');
  return dayFirst.ok && monthFirst.ok && dayFirst.date !== monthFirst.date;
}

/**
 * Reads a timestamp that includes its time zone. Without one, the moment is uncertain.
 *
 * @param text - An ISO 8601 timestamp.
 * @returns The exact moment, or null if the text is not a valid timestamp.
 */
export function readTimestamp(text: string | null): Date | null {
  const match = ISO_TIMESTAMP.exec(tidy(text ?? ''));
  if (!match?.[1] || !readDate(match[1], 'YMD').ok) return null;
  const moment = new Date(match[0]);
  return Number.isNaN(moment.getTime()) ? null : moment;
}

/**
 * Finds the calendar date in the UK at a given moment, allowing for British Summer Time.
 *
 * @param moment - Any moment in time.
 * @returns An ISO 8601 date.
 */
export function toUkDate(moment: Date): string {
  // The Swedish locale writes dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London' }).format(moment);
}

/**
 * Counts full years between two dates.
 *
 * @param from - ISO date, such as a date of birth.
 * @param to - ISO date, such as the day a sample was collected.
 * @returns Whole years. Negative if `to` is before `from`.
 */
export function fullYearsBetween(from: string, to: string): number {
  const years = Number(to.slice(0, 4)) - Number(from.slice(0, 4));
  return to.slice(5) < from.slice(5) ? years - 1 : years;
}

/**
 * Writes a date in words, so that nobody can confuse the day and the month.
 *
 * @param isoDate - A date as YYYY-MM-DD.
 * @returns Text such as "3 April 2026".
 */
export function toDateInWords(isoDate: string): string {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${isoDate}T00:00:00Z`),
  );
}
