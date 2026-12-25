import { tidy } from './text.js';

/** Result of checking an NHS number. */
export type NhsNumberCheck =
  | { ok: true; nhsNumber: string }
  | {
      ok: false;
      code: 'NHS_MISSING' | 'NHS_FORMAT' | 'NHS_CHECK_DIGIT' | 'NHS_PLACEHOLDER';
      message: string;
    };

/**
 * Checks an NHS number, including its final check digit (the Modulus 11 method).
 *
 * @param text - The number as sent, with or without spaces.
 * @returns The ten digits, or the reason the number cannot be trusted.
 */
export function checkNhsNumber(text: string | null): NhsNumberCheck {
  const digits = tidy(text ?? '').replace(/[\s-]/gu, '');

  if (digits === '') {
    return {
      ok: false,
      code: 'NHS_MISSING',
      message: 'There is no NHS number, so we cannot be sure who this result belongs to.',
    };
  }
  if (!/^\d{10}$/u.test(digits)) {
    return {
      ok: false,
      code: 'NHS_FORMAT',
      message: `The NHS number "${digits}" is not 10 digits.`,
    };
  }
  // Numbers such as 1111111111 pass the check digit test but are only used as placeholders.
  if (/^(\d)\1{9}$/u.test(digits)) {
    return {
      ok: false,
      code: 'NHS_PLACEHOLDER',
      message: `The NHS number "${digits}" is a placeholder, not a real number.`,
    };
  }

  let sum = 0;
  for (let position = 0; position < 9; position += 1) {
    sum += Number(digits[position]) * (10 - position);
  }
  const remainder = 11 - (sum % 11);
  const expected = remainder === 11 ? 0 : remainder;

  // A remainder of 10 is never issued, and can never equal a single digit.
  if (expected !== Number(digits[9])) {
    return {
      ok: false,
      code: 'NHS_CHECK_DIGIT',
      message: `The NHS number "${digits}" fails its check digit, so it was probably mistyped.`,
    };
  }
  return { ok: true, nhsNumber: digits };
}
