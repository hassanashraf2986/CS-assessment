import { Decimal } from 'decimal.js';
import type { ReasonCode } from './reason-codes.js';
import { tidy } from './text.js';

/** A sign showing that the true value is beyond what the lab could measure. */
export type Comparator = '<' | '<=' | '>' | '>=';

/** Result of reading a value. */
export type ValueReading =
  | { ok: true; comparator: Comparator | null; number: Decimal }
  | { ok: false; code: ReasonCode; message: string };

const NUMBER = /^(<=|>=|<|>|≤|≥)?\s?(-?)(\d{1,12}(?:\.\d{1,10})?)$/u;
const WITH_THOUSANDS_COMMAS = /^(?:<=|>=|<|>|≤|≥)?\s?-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/u;
const UNCLEAR_NUMBER = /^[<>≤≥=\s+-]*[\d.,]+(?:e[+-]?\d+)?$/iu;
const UNUSABLE_SAMPLE =
  /H(?:A?E)MOLY[SZ]|CLOTT|INSUFFICIENT|LIPAEMIC|LIPEMIC|CONTAMINAT|UNSUITABLE|LEAK|QNS|NOT TESTED/u;
const NUMBER_AT_START = /^[^\p{L}\d.,-]*(\d{1,12}(?:[.,]\d{1,10})?|[.,]\d{1,10})/u;
const ONE_THOUSANDS_COMMA = /^\d{1,3},\d{3}$/u;
const NOT_FINAL = /PENDING|TO FOLLOW|IN PROGRESS|AWAIT|\bTBC\b/u;

/**
 * Reads a result value. Anything that is not clearly one number is refused, never guessed.
 *
 * @param text - The value exactly as the lab sent it.
 * @param allowThousandsComma - True only for a lab known to write 1,250 for 1250.
 * @returns The exact number and any comparator, or the reason it was refused.
 */
export function readValue(text: string | null, allowThousandsComma: boolean): ValueReading {
  const value = tidy(text ?? '');
  if (value === '') {
    return { ok: false, code: 'VALUE_MISSING', message: 'The lab sent no result value.' };
  }

  const upper = value.toUpperCase();
  if (UNUSABLE_SAMPLE.test(upper)) {
    return {
      ok: false,
      code: 'SAMPLE_UNUSABLE',
      message: `The lab could not test this sample ("${value}"). A new sample is probably needed.`,
    };
  }
  if (NOT_FINAL.test(upper)) {
    return {
      ok: false,
      code: 'RESULT_PENDING',
      message: `The result is not final yet ("${value}"). Wait for the lab to send it.`,
    };
  }

  const withoutCommas =
    allowThousandsComma && WITH_THOUSANDS_COMMAS.test(value) ? value.replaceAll(',', '') : value;
  const match = NUMBER.exec(withoutCommas);
  if (!match?.[3]) {
    return UNCLEAR_NUMBER.test(value)
      ? {
          ok: false,
          code: 'VALUE_FORMAT',
          message: `The number "${value}" could be read in more than one way.`,
        }
      : { ok: false, code: 'VALUE_NOT_NUMBER', message: `"${value}" is not a single number.` };
  }
  if (match[2] === '-') {
    return {
      ok: false,
      code: 'VALUE_NEGATIVE',
      message: `The value ${value} is below zero, which is impossible for this test.`,
    };
  }

  const comparator = (match[1]?.replace('≤', '<=').replace('≥', '>=') ?? null) as Comparator | null;
  return { ok: true, comparator, number: new Decimal(match[3]) };
}

/**
 * Finds the number at the start of a value that was refused, such as the 7.0 in "7.0*" or "7,0".
 * Use it only to decide how urgent a held record is. It is a guess, so it is never a result.
 *
 * @param text - The value exactly as the lab sent it.
 * @returns Each way to read the number. Empty if the text does not start with one.
 */
export function guessNumbers(text: string | null): Decimal[] {
  const written = NUMBER_AT_START.exec(tidy(text ?? ''))?.[1];
  if (!written) return [];
  const readings = [written.replace(',', '.')];
  if (ONE_THOUSANDS_COMMA.test(written)) readings.push(written.replace(',', ''));
  return readings.map((reading) => new Decimal(reading));
}
