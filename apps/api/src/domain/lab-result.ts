import type { LabCode } from './parsers/source-record.js';
import type { NoteCode } from './reason-codes.js';
import type { Flag } from './flag.js';
import type { Comparator } from './values.js';

/** Who a result belongs to, once every part has been checked. */
export interface PatientIdentity {
  nhsNumber: string;
  familyName: string;
  givenName: string;
  birthDate: string;
}

/** The single format that every lab's results become. Documented in docs/DATA-FORMAT.md. */
export interface LabResult {
  schemaVersion: '1.0';
  source: { lab: LabCode; resultId: string; reportId: string | null; rowNumber: number };
  patient: PatientIdentity;
  test: { code: string; name: string };
  collected: { date: string; dateTime: string | null };
  /** The number is text so that no digit is ever lost. */
  value: { comparator: Comparator | null; number: string; unit: string };
  original: {
    test: string;
    value: string;
    unit: string;
    collected: string;
    labFlag: string | null;
  };
  conversion: { rule: string; factor: string } | null;
  flag: Flag & { rangeVersion: string };
  notes: NoteCode[];
}
