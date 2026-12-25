import { tidy, toDisplayName } from '../text.js';

/** A name split into two parts. A part is null if it could not be found. */
export interface SplitName {
  familyName: string | null;
  givenName: string | null;
}

const UNREADABLE: SplitName = { familyName: null, givenName: null };

/**
 * Splits "Alex Example" style names. The last word becomes the family name.
 *
 * @param text - Full name as sent.
 * @returns Both parts, or nulls if there are fewer than two words or an unexpected comma.
 */
export function splitFullName(text: string): SplitName {
  const words = tidy(text).split(' ');
  if (words.length < 2 || text.includes(',')) return UNREADABLE;
  return {
    familyName: toDisplayName(words.at(-1) ?? ''),
    givenName: toDisplayName(words.slice(0, -1).join(' ')),
  };
}

/**
 * Splits "EXAMPLE, Alex" style names.
 *
 * @param text - Name with the family name first.
 * @returns Both parts, or nulls if there is not exactly one comma with text on both sides.
 */
export function splitFamilyFirstName(text: string): SplitName {
  const parts = text.split(',').map(tidy);
  const [family, given] = parts;
  if (parts.length !== 2 || !family || !given) return UNREADABLE;
  return { familyName: toDisplayName(family), givenName: toDisplayName(given) };
}
