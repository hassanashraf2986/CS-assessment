import type { DateOrder } from '../dates.js';
import type { FileRejectCode, Problem } from '../reason-codes.js';

/** The three labs. */
export type LabCode = 'LAB_A' | 'LAB_B' | 'LAB_C';

/** How one lab writes its files. */
export interface LabProfile {
  lab: LabCode;
  /** Name shown to staff. */
  name: string;
  dateOrder: DateOrder;
  /** True if this lab writes 1,250 for one thousand two hundred and fifty. */
  thousandsCommas: boolean;
}

/** Column or field name used by the lab, with the text it sent. */
export type SourceFields = Record<string, string | null>;

/** The parts of a record that every lab sends, still as the lab wrote them. */
export interface SourceValues {
  reportId: string | null;
  nhsNumber: string | null;
  familyName: string | null;
  givenName: string | null;
  birthDate: string | null;
  testCode: string | null;
  testName: string | null;
  value: string | null;
  unit: string | null;
  collected: string | null;
  labFlag: string | null;
}

/** One record from a file. Nothing has been judged yet, except whether it could be read. */
export interface SourceRecord {
  /** Position in the file, starting at 1 and not counting headings. */
  rowNumber: number;
  resultId: string | null;
  /** The record exactly as sent. */
  raw: string;
  /** Null if the columns do not line up, because naming them would be a guess. */
  fields: SourceFields | null;
  values: SourceValues | null;
  /** Problems with the record's structure. */
  problems: Problem[];
}

/** A file that could be read. */
export interface ParsedFile {
  ok: true;
  profile: LabProfile;
  records: SourceRecord[];
  /** When the lab created the file, if it says so. */
  exportedAt: Date | null;
}

/** A file that could not be read safely. */
export interface RejectedFile {
  ok: false;
  code: FileRejectCode;
  message: string;
}
