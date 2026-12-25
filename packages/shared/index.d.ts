/**
 * The contract between the API and the web app.
 * These types describe what is sent over HTTP. They contain no code.
 */

export type Role = 'DOCTOR' | 'LAB_STAFF';
export type LabCode = 'LAB_A' | 'LAB_B' | 'LAB_C';
export type FlagLevel = 'NORMAL' | 'ABNORMAL' | 'CRITICAL';
export type FlagDirection = 'LOW' | 'HIGH';

/** What the user must do next after a correct password. */
export type SignInStep = 'DONE' | 'ENTER_CODE' | 'SET_UP_CODE';

export interface CurrentUser {
  id: string;
  displayName: string;
  role: Role;
  /** Anything except DONE means the user cannot see patient data yet. */
  nextStep: SignInStep;
  idleMinutes: number;
}

/** What a new user needs to add the portal to an authenticator app. */
export interface MfaSetup {
  secret: string;
  /** A QR code image as a data URL. */
  qrCode: string;
}

export interface ImportSummary {
  id: string;
  lab: LabCode | null;
  fileName: string;
  status: 'COMPLETED' | 'REJECTED';
  /** Why the file was rejected, in plain English. */
  rejectMessage: string | null;
  totalRows: number;
  importedRows: number;
  heldRows: number;
  duplicateRows: number;
  uploadedBy: string;
  uploadedAt: string;
}

/** One line of an import, showing what happened to it. */
export interface ImportRowSummary {
  rowNumber: number;
  sourceResultId: string | null;
  outcome: 'IMPORTED' | 'HELD' | 'DUPLICATE';
  heldRecordId: string | null;
  reasons: string[];
}

export interface ImportDetail extends ImportSummary {
  rows: ImportRowSummary[];
}

export interface HeldRecordSummary {
  id: string;
  lab: LabCode;
  sourceResultId: string | null;
  mayBeCritical: boolean;
  reasons: { code: string; field: string; message: string }[];
  receivedAt: string;
  closedAt: string | null;
}

export interface HeldRecordDetail extends HeldRecordSummary {
  importId: string;
  fileName: string;
  rowNumber: number;
  rawRecord: string;
  fields: Record<string, string | null> | null;
  /** Names in `fields` that caused a problem. */
  problemFields: string[];
  closedBy: string | null;
  closeNote: string | null;
}

export interface PatientSummary {
  /** Our own ID. It is safe in a web address, unlike an NHS number. */
  id: string;
  nhsNumber: string;
  name: string;
  birthDate: string;
}

export interface ResultSummary {
  id: string;
  patient: PatientSummary;
  testName: string;
  /** Value as shown to a doctor, with any < or > sign. */
  value: string;
  unit: string;
  flag: FlagLevel;
  direction: FlagDirection | null;
  collectedOn: string;
  lab: LabCode;
  hasWarning: boolean;
  review: { by: string; at: string } | null;
}

/** The limits that were used to flag a result. Null means no limit on that side. */
export interface RangeLimits {
  version: string;
  normalLow: string | null;
  normalHigh: string | null;
  criticalLow: string | null;
  criticalHigh: string | null;
}

/** One result on the patient's page. */
export interface PatientResult extends ResultSummary {
  range: RangeLimits;
}

/** Every imported result for one patient. */
export interface PatientResults {
  patient: PatientSummary;
  warnings: string[];
  /** In order of test name, with the newest result of each test first. */
  results: PatientResult[];
}

export interface ResultDetail extends ResultSummary {
  sourceResultId: string;
  sourceReportId: string | null;
  collectedAt: string | null;
  importedAt: string;
  /** The exact converted value, before any rounding for display. */
  exactValue: string;
  range: RangeLimits;
  original: {
    test: string;
    value: string;
    unit: string;
    collected: string;
    labFlag: string | null;
  };
  conversion: { rule: string; factor: string } | null;
  warnings: string[];
  notes: string[];
  history: { at: string; by: string; action: string }[];
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** Numbers that need attention. Contains no patient details. */
export interface Alerts {
  heldMayBeCritical: number;
  /** Only sent to doctors. */
  unreviewedCritical: number | null;
}

/** Every error follows RFC 9457, "Problem Details for HTTP APIs". */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  requestId: string;
}
