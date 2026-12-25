import { readTimestamp } from '../dates.js';
import type { Problem } from '../reason-codes.js';
import { tidy, toDisplayName } from '../text.js';
import type { LabProfile, ParsedFile, RejectedFile, SourceRecord } from './source-record.js';

const PROFILE: LabProfile = {
  lab: 'LAB_B',
  name: 'Lab B',
  dateOrder: 'YMD',
  thousandsCommas: false,
};

type JsonObject = Record<string, unknown>;

/** Newer JavaScript features that keep a number's original text, not yet in TypeScript's types. */
const ExactJson = JSON as unknown as {
  parse(
    text: string,
    reviver: (key: string, value: unknown, context: { source?: string }) => unknown,
  ): unknown;
  rawJSON(text: string): unknown;
  isRawJSON(value: unknown): value is { rawJSON: string };
};

/** Parses JSON but keeps each number as it was written, so 4.0 does not become 4. */
function parseKeepingNumbers(text: string): unknown {
  return ExactJson.parse(text, (_key, value, context) =>
    typeof value === 'number' && context.source ? ExactJson.rawJSON(context.source) : value,
  );
}

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  !ExactJson.isRawJSON(value);

/** Reads text fields and remembers which ones held something that is not text or a number. */
class FieldReader {
  readonly problems: Problem[] = [];

  /** Returns the field as text, or null if it is missing or null. */
  read(source: JsonObject, key: string): string | null {
    const value = source[key];
    if (value === undefined || value === null) return null;
    if (ExactJson.isRawJSON(value)) return value.rawJSON;
    // Characters that PostgreSQL cannot store become the "damaged text" mark.
    if (typeof value === 'string') return value.toWellFormed().replaceAll('\u0000', '\uFFFD');
    this.problems.push({
      code: 'FIELD_TYPE',
      field: key,
      message: `The field "${key}" does not contain a single value.`,
    });
    return null;
  }
}

/** Turns one observation, together with its report and patient, into a record. */
function readObservation(
  report: JsonObject,
  observation: unknown,
  rowNumber: number,
): SourceRecord {
  const { observations: _others, ...reportOnly } = report;
  const raw = JSON.stringify({ ...reportOnly, observation });
  if (!isObject(observation) || !isObject(report.patient)) {
    return {
      rowNumber,
      resultId: null,
      raw,
      fields: null,
      values: null,
      problems: [
        {
          code: 'FIELD_TYPE',
          field: 'record',
          message: 'This record has no patient details, or the result is not in the usual layout.',
        },
      ],
    };
  }

  const reader = new FieldReader();
  const patient = report.patient;
  const familyName = reader.read(patient, 'familyName');
  const givenName = reader.read(patient, 'givenName');
  const values = {
    reportId: reader.read(report, 'reportId'),
    nhsNumber: reader.read(patient, 'nhsNumber'),
    familyName: familyName && toDisplayName(tidy(familyName)),
    givenName: givenName && toDisplayName(tidy(givenName)),
    birthDate: reader.read(patient, 'birthDate'),
    testCode: null,
    testName: reader.read(observation, 'test'),
    value: reader.read(observation, 'value'),
    unit: reader.read(observation, 'units'),
    collected: reader.read(report, 'collectedAt'),
    labFlag: reader.read(observation, 'labFlag'),
  };
  const observationId = reader.read(observation, 'observationId');

  return {
    rowNumber,
    resultId: tidy(observationId ?? '') || null,
    raw,
    fields: {
      observationId,
      reportId: values.reportId,
      nhsNumber: values.nhsNumber,
      familyName,
      givenName,
      birthDate: values.birthDate,
      collectedAt: values.collected,
      test: values.testName,
      value: values.value,
      units: values.unit,
      labFlag: values.labFlag,
    },
    values,
    problems: reader.problems,
  };
}

/** A report that cannot be opened still becomes one record, so it is never dropped. */
function unreadableReport(report: unknown, rowNumber: number, message: string): SourceRecord {
  return {
    rowNumber,
    resultId: null,
    raw: JSON.stringify(report) ?? 'null',
    fields: null,
    values: null,
    problems: [{ code: 'FIELD_TYPE', field: 'record', message }],
  };
}

/**
 * Reads a JSON file from Lab B. Each result in each report becomes one record.
 *
 * @param text - The file's text, without a byte order mark.
 * @returns Every result as a record, or the reason the file was rejected.
 */
export function parseLabB(text: string): ParsedFile | RejectedFile {
  let content: unknown;
  try {
    content = parseKeepingNumbers(text);
  } catch {
    return {
      ok: false,
      code: 'FILE_DAMAGED',
      message: 'The JSON file is damaged or was cut off before the end.',
    };
  }
  if (!isObject(content) || content.laboratory !== 'Lab B' || !Array.isArray(content.reports)) {
    return {
      ok: false,
      code: 'FILE_LAYOUT_UNKNOWN',
      message: "This JSON file does not match Lab B's layout. Check that it is the lab's file.",
    };
  }

  const records: SourceRecord[] = [];
  for (const report of content.reports as unknown[]) {
    const next = (): number => records.length + 1;
    if (!isObject(report) || !Array.isArray(report.observations)) {
      records.push(unreadableReport(report, next(), 'This report is not in the usual layout.'));
    } else if (report.observations.length === 0) {
      records.push(unreadableReport(report, next(), 'This report contains no results.'));
    } else {
      for (const observation of report.observations as unknown[]) {
        records.push(readObservation(report, observation, next()));
      }
    }
  }

  const exportedAt = typeof content.exportedAt === 'string' ? content.exportedAt : null;
  return { ok: true, profile: PROFILE, records, exportedAt: readTimestamp(exportedAt) };
}
