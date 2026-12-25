/** Matches accented letters that were damaged by a wrong character set, such as "ZoÃ«". */
const DAMAGED_TEXT = /\uFFFD|[\u00C2\u00C3][\u0080-\u00BF]|\u00E2\u20AC/;

/**
 * Removes spaces at both ends and turns repeated spaces into one.
 *
 * @param text - Text as sent by the lab.
 * @returns Tidied text with accents kept in their standard form.
 */
export function tidy(text: string): string {
  return text.normalize('NFC').replace(/\s+/gu, ' ').trim();
}

/**
 * Reports whether text contains characters that were damaged before we received it.
 *
 * @param text - Text to check.
 * @returns True if the text should not be trusted.
 */
export function looksDamaged(text: string): boolean {
  return DAMAGED_TEXT.test(text);
}

/**
 * Builds the form of a name used for matching and searching. It is never shown to users.
 * "Renée D'Example-Test" and "RENEE D’EXAMPLE TEST" both become "renee dexample test".
 *
 * @param text - A name, or the text typed into the search box.
 * @returns Lower-case text without accents, apostrophes or hyphens.
 */
export function toSearchName(text: string): string {
  return tidy(
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/['’‘`´]/gu, '')
      .replace(/[-‐‑–.]/gu, ' ')
      .toLowerCase(),
  );
}

/**
 * Turns a name in capitals into normal case. Names already in mixed case are left alone,
 * because "McDonald" must not become "Mcdonald".
 *
 * @param name - One part of a name.
 * @returns The name in a form suitable for display.
 */
export function toDisplayName(name: string): string {
  if (name !== name.toUpperCase()) return name;
  return name
    .toLowerCase()
    .replace(/(^|[\s'’-])(\p{L})/gu, (_all, before: string, letter: string) => {
      return before + letter.toUpperCase();
    });
}

/**
 * Prepares a unit or test name for lookup: no spaces, one form of the micro sign, lower case.
 *
 * @param text - A unit or test name.
 * @returns A key for comparing two spellings of the same thing.
 */
export function toLookupKey(text: string): string {
  return tidy(text)
    .replace(/[\u00B5\u03BC]/gu, 'u')
    .replace(/\s/gu, '')
    .toLowerCase();
}
