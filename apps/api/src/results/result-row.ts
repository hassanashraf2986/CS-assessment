import type {
  FlagDirection,
  FlagLevel,
  LabCode,
  PatientResults,
  RangeLimits,
  ResultDetail,
  ResultSummary,
} from '@lrp/shared';
import { Decimal } from 'decimal.js';
import type { ReferenceRange } from '../domain/clinical-config.js';
import { toDisplayValue } from '../domain/display-value.js';
import { NOTE_MESSAGES } from '../domain/reason-codes.js';
import type { Comparator } from '../domain/values.js';

/** One result joined with its patient, range and review, as read from the database. */
export interface ResultRow {
  id: string;
  patient_id: string;
  nhs_number: string;
  given_name: string;
  family_name: string;
  birth_date: string;
  identity_disputed_at: Date | null;
  lab: LabCode;
  source_result_id: string;
  source_report_id: string | null;
  comparator: Comparator | null;
  value: string;
  unit: string;
  original_test: string;
  original_value: string;
  original_unit: string;
  original_collected: string;
  original_lab_flag: string | null;
  conversion_rule: string | null;
  conversion_factor: string;
  collected_on: string;
  collected_at: Date | null;
  created_at: Date;
  flag: FlagLevel;
  flag_direction: FlagDirection | null;
  note_codes: string[];
  disputed_at: Date | null;
  range_version: string;
  test_code: string;
  test_name: string;
  normal_low: string | null;
  normal_high: string | null;
  critical_low: string | null;
  critical_high: string | null;
  reviewed_by_name: string | null;
  reviewed_at: Date | null;
}

/** The columns and joins that produce a {@link ResultRow}. */
export const RESULT_COLUMNS = `
  l.*, p.nhs_number, p.given_name, p.family_name, p.birth_date, p.identity_disputed_at,
  s.version AS range_version, g.test_name, g.normal_low, g.normal_high, g.critical_low,
  g.critical_high, u.display_name AS reviewed_by_name, v.reviewed_at`;

/** Tables joined to each result. Use together with {@link RESULT_COLUMNS}. */
export const RESULT_TABLES = `
  FROM lab_results l
  JOIN patients p ON p.id = l.patient_id
  JOIN reference_range_sets s ON s.id = l.range_set_id
  JOIN reference_ranges g ON g.range_set_id = l.range_set_id AND g.test_code = l.test_code
  LEFT JOIN result_reviews v ON v.result_id = l.id
  LEFT JOIN users u ON u.id = v.reviewed_by`;

const IDENTITY_WARNING =
  'Another record with this NHS number has a different name or date of birth. Confirm who this patient is.';

const toDecimal = (text: string | null): Decimal | null =>
  text === null ? null : new Decimal(text);

/** Rebuilds the range that was used when this result was flagged. */
function toRange(row: ResultRow): ReferenceRange {
  return {
    code: row.test_code,
    name: row.test_name,
    unit: row.unit,
    normal: { low: toDecimal(row.normal_low), high: toDecimal(row.normal_high) },
    critical: { low: toDecimal(row.critical_low), high: toDecimal(row.critical_high) },
  };
}

const toRangeLimits = (row: ResultRow): RangeLimits => ({
  version: row.range_version,
  normalLow: row.normal_low,
  normalHigh: row.normal_high,
  criticalLow: row.critical_low,
  criticalHigh: row.critical_high,
});

/**
 * Turns a database row into a line for the doctor's list.
 *
 * @param row - The row.
 * @returns What the list shows.
 */
export function toResultSummary(row: ResultRow): ResultSummary {
  return {
    id: row.id,
    patient: {
      id: row.patient_id,
      nhsNumber: row.nhs_number,
      name: `${row.given_name} ${row.family_name}`,
      birthDate: row.birth_date,
    },
    testName: row.test_name,
    value: toDisplayValue(row.comparator, new Decimal(row.value), toRange(row)),
    unit: row.unit,
    flag: row.flag,
    direction: row.flag_direction,
    collectedOn: row.collected_on,
    lab: row.lab,
    hasWarning: row.disputed_at !== null || row.identity_disputed_at !== null,
    review:
      row.reviewed_by_name && row.reviewed_at
        ? { by: row.reviewed_by_name, at: row.reviewed_at.toISOString() }
        : null,
  };
}

/**
 * Turns a database row into the full result page.
 *
 * @param row - The row.
 * @param history - Who has viewed or reviewed the result.
 * @returns Everything a doctor needs to check the flag for themselves.
 */
export function toResultDetail(row: ResultRow, history: ResultDetail['history']): ResultDetail {
  const warnings: string[] = [];
  if (row.disputed_at) {
    warnings.push(
      'The lab has since sent different details for this result. Check with the lab before you rely on it.',
    );
  }
  if (row.identity_disputed_at) {
    warnings.push(IDENTITY_WARNING);
  }
  return {
    ...toResultSummary(row),
    sourceResultId: row.source_result_id,
    sourceReportId: row.source_report_id,
    collectedAt: row.collected_at?.toISOString() ?? null,
    importedAt: row.created_at.toISOString(),
    exactValue: `${row.comparator ?? ''}${row.value}`,
    range: toRangeLimits(row),
    original: {
      test: row.original_test,
      value: row.original_value,
      unit: row.original_unit,
      collected: row.original_collected,
      labFlag: row.original_lab_flag,
    },
    conversion: row.conversion_rule
      ? { rule: row.conversion_rule, factor: row.conversion_factor }
      : null,
    warnings,
    notes: row.note_codes.map((code) => (NOTE_MESSAGES as Record<string, string>)[code] ?? code),
    history,
  };
}

/**
 * Turns all of one patient's rows into the patient's page.
 *
 * @param rows - The patient's rows, already in order. There must be at least one.
 * @returns The patient, any warning about who they are, and every result.
 */
export function toPatientResults(rows: [ResultRow, ...ResultRow[]]): PatientResults {
  return {
    patient: toResultSummary(rows[0]).patient,
    warnings: rows[0].identity_disputed_at ? [IDENTITY_WARNING] : [],
    results: rows.map((row) => ({ ...toResultSummary(row), range: toRangeLimits(row) })),
  };
}
