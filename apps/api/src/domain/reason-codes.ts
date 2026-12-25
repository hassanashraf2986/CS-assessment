/**
 * Every reason a record or file can be refused, and every note a doctor can see.
 * The meaning of each code is documented in docs/VALIDATION.md.
 */

/** Why a single record was held for review. */
export const REASON_CODES = [
  'COLUMN_COUNT',
  'FIELD_TYPE',
  'RESULT_ID_MISSING',
  'NOT_A_RESULT',
  'TEXT_DAMAGED',
  'NHS_MISSING',
  'NHS_FORMAT',
  'NHS_CHECK_DIGIT',
  'NHS_PLACEHOLDER',
  'PATIENT_DOB_MISMATCH',
  'PATIENT_NAME_MISMATCH',
  'NAME_UNREADABLE',
  'DOB_INVALID',
  'PATIENT_UNDER_18',
  'TEST_NO_RANGE',
  'TEST_NAME_CONFLICT',
  'UNIT_MISSING',
  'UNIT_UNKNOWN',
  'VALUE_MISSING',
  'SAMPLE_UNUSABLE',
  'RESULT_PENDING',
  'VALUE_NOT_NUMBER',
  'VALUE_NEGATIVE',
  'VALUE_FORMAT',
  'VALUE_IMPLAUSIBLE',
  'COMPARATOR_UNCLEAR',
  'DATE_MISSING',
  'DATE_IMPOSSIBLE',
  'DATE_FORMAT',
  'DATE_IN_FUTURE',
  'DATE_BEFORE_BIRTH',
  'DATE_ORDER_SUSPECT',
  'RESULT_CONFLICT',
  'RESULT_CHANGED',
  'CONFLICT_OPEN',
] as const;

/** One reason from {@link REASON_CODES}. */
export type ReasonCode = (typeof REASON_CODES)[number];

/** Why a whole file was rejected. */
export const FILE_REJECT_CODES = [
  'FILE_EMPTY',
  'FILE_TOO_LARGE',
  'FILE_TYPE',
  'FILE_ENCODING',
  'FILE_LAYOUT_UNKNOWN',
  'FILE_DAMAGED',
] as const;

/** One reason from {@link FILE_REJECT_CODES}. */
export type FileRejectCode = (typeof FILE_REJECT_CODES)[number];

/** Something a doctor should know about an imported result. */
export type NoteCode =
  'NOTE_LAB_FLAG_DIFFERS' | 'NOTE_FASTING_NOT_STATED' | 'NOTE_OLD_RESULT' | 'NOTE_POSSIBLE_REPEAT';

/** One problem found in one field, with a sentence that staff can act on. */
export interface Problem {
  code: ReasonCode;
  field: string;
  message: string;
}

/** Plain-English text for each note. */
export const NOTE_MESSAGES: Record<NoteCode, string> = {
  NOTE_LAB_FLAG_DIFFERS:
    "The lab's own flag disagrees with ours. Check the value against the range shown.",
  NOTE_FASTING_NOT_STATED:
    'The lab did not say whether the patient was fasting. The fasting range was used.',
  NOTE_OLD_RESULT: 'This sample was collected more than 12 months before it was imported.',
  NOTE_POSSIBLE_REPEAT:
    'The same value for this patient, test and date was also sent under another result ID.',
};
