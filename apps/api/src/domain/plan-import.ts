import { createHash } from 'node:crypto';
import { type Assessment, assessRecord } from './assess-record.js';
import type { ClinicalConfig } from './clinical-config.js';
import { readDate, toDateInWords } from './dates.js';
import type { LabResult, PatientIdentity } from './lab-result.js';
import type { LabCode, ParsedFile, SourceRecord } from './parsers/source-record.js';
import type { Problem } from './reason-codes.js';
import { tidy, toSearchName } from './text.js';

/** What the portal already knows about a patient. */
export interface KnownPatient {
  birthDate: string;
  searchName: string;
}

/** What is already stored that could affect this import. */
export interface ExistingRecords {
  /** Content of records already imported, or held and still open. */
  receivedHashes: ReadonlySet<string>;
  /** Result IDs already imported from this lab. */
  importedResultIds: ReadonlySet<string>;
  /** Result IDs with an open disagreement on the review list. */
  openConflictIds: ReadonlySet<string>;
  /** Patients by NHS number. */
  patients: ReadonlyMap<string, KnownPatient>;
  /** Keys from {@link repeatKey} for results already imported from this lab. */
  repeatKeys: ReadonlySet<string>;
}

/** The decision for one record. */
export type PlannedRow = {
  record: SourceRecord;
  contentHash: string;
} & (
  | { outcome: 'IMPORTED'; result: LabResult }
  | { outcome: 'HELD'; problems: Problem[]; mayBeCritical: boolean }
  | { outcome: 'DUPLICATE' }
);

/** Every decision for one file. Nothing has been saved yet. */
export interface ImportPlan {
  lab: LabCode;
  rows: PlannedRow[];
  newPatients: PatientIdentity[];
  /** NHS numbers whose name or date of birth does not match between records. */
  disputedNhsNumbers: Set<string>;
  /** Imported result IDs for which the lab has now sent something different. */
  disputedResultIds: Set<string>;
}

/**
 * Creates a fingerprint of a record's content. Spacing and column order do not change it.
 *
 * @param lab - The lab that sent the record.
 * @param record - The record.
 * @returns A SHA-256 hash in hexadecimal.
 */
export function hashContent(lab: LabCode, record: SourceRecord): string {
  const content = record.fields
    ? Object.entries(record.fields)
        .map(([name, text]) => [name, tidy(text ?? '')])
        .sort(([a = ''], [b = '']) => (a < b ? -1 : 1))
    : tidy(record.raw);
  return createHash('sha256')
    .update(JSON.stringify([lab, content]))
    .digest('hex');
}

/** The details that must all match for a result to look like a repeat. */
export interface RepeatDetails {
  nhsNumber: string;
  testCode: string;
  collected: string;
  comparator: string | null;
  number: string;
}

/**
 * Creates a key that is equal for two results with the same patient, test, date and value.
 *
 * @param result - The parts of a result that matter.
 * @returns A key for spotting a result sent again under a new ID.
 */
export function repeatKey(result: RepeatDetails): string {
  const { nhsNumber, testCode, collected, comparator, number } = result;
  return [nhsNumber, testCode, collected, `${comparator ?? ''}${number}`].join('|');
}

const repeatKeyOf = (result: LabResult): string =>
  repeatKey({
    nhsNumber: result.patient.nhsNumber,
    testCode: result.test.code,
    collected: result.collected.dateTime ?? result.collected.date,
    comparator: result.value.comparator,
    number: result.value.number,
  });

/** One line that only makes sense in the other day/month order casts doubt on the whole file. */
function hasSwappedDates(file: ParsedFile): boolean {
  return file.records.some(({ values }) =>
    [values?.birthDate, values?.collected].some((text) => {
      const reading = readDate(text ?? null, file.profile.dateOrder);
      return !reading.ok && reading.problem === 'OTHER_ORDER';
    }),
  );
}

/** Compares a record's patient with what we already know under the same NHS number. */
function findIdentityProblems(patient: PatientIdentity, known: KnownPatient): Problem[] {
  const problems: Problem[] = [];
  if (patient.birthDate !== known.birthDate) {
    problems.push({
      code: 'PATIENT_DOB_MISMATCH',
      field: 'birthDate',
      message:
        'This NHS number is already linked to a different date of birth ' +
        `(${toDateInWords(known.birthDate)}). This record says ${toDateInWords(patient.birthDate)}.`,
    });
  }
  if (toSearchName(`${patient.givenName} ${patient.familyName}`) !== known.searchName) {
    problems.push({
      code: 'PATIENT_NAME_MISMATCH',
      field: 'name',
      message: 'This NHS number is already linked to a patient with a different name.',
    });
  }
  return problems;
}

/** Counts how many different versions of each result ID appear in the file. */
function countVersions(rows: { id: string | null; hash: string }[]): Map<string, number> {
  const versions = new Map<string, Set<string>>();
  for (const { id, hash } of rows) {
    if (id) versions.set(id, (versions.get(id) ?? new Set()).add(hash));
  }
  return new Map([...versions].map(([id, hashes]) => [id, hashes.size]));
}

/**
 * Decides what happens to every record in a file. It reads nothing from the database and saves
 * nothing, so the same input always gives the same plan.
 *
 * @param file - A file that was read successfully.
 * @param existing - What is already stored.
 * @param config - Clinical settings.
 * @param now - The moment of import.
 * @returns One decision per record, in file order, and the changes that follow from them.
 */
export function planImport(
  file: ParsedFile,
  existing: ExistingRecords,
  config: ClinicalConfig,
  now: Date,
): ImportPlan {
  const { profile, exportedAt } = file;
  const context = { config, profile, now, exportedAt, dateOrderSuspect: hasSwappedDates(file) };
  const hashed = file.records.map((record) => ({
    record,
    id: record.resultId,
    hash: hashContent(profile.lab, record),
  }));
  const versions = countVersions(hashed);

  const seen = new Set(existing.receivedHashes);
  const patients = new Map(existing.patients);
  const repeats = new Set(existing.repeatKeys);
  const plan: ImportPlan = {
    lab: profile.lab,
    rows: [],
    newPatients: [],
    disputedNhsNumbers: new Set(),
    disputedResultIds: new Set(),
  };

  /** Finds problems that only show up when a record is compared with others. */
  const compareWithOthers = (id: string | null, assessment: Assessment): Problem[] => {
    const problems: Problem[] = [];
    const add = (code: Problem['code'], message: string): void => {
      problems.push({ code, field: 'resultId', message });
    };
    if (id && existing.importedResultIds.has(id)) {
      plan.disputedResultIds.add(id);
      add(
        'RESULT_CHANGED',
        `Result ${id} was imported earlier with different details. ` +
          'Ask the lab which version is right. The earlier result now shows a warning.',
      );
    } else if (id && existing.openConflictIds.has(id)) {
      add('CONFLICT_OPEN', `Result ${id} already has an open question on the review list.`);
    } else if (id && (versions.get(id) ?? 0) > 1) {
      add(
        'RESULT_CONFLICT',
        `Result ${id} appears more than once in this file with different details. ` +
          'Ask the lab which one is right.',
      );
    }
    const known = assessment.patient && patients.get(assessment.patient.nhsNumber);
    if (assessment.patient && known) {
      const mismatches = findIdentityProblems(assessment.patient, known);
      if (mismatches.length > 0) plan.disputedNhsNumbers.add(assessment.patient.nhsNumber);
      problems.push(...mismatches);
    }
    return problems;
  };

  for (const { record, id, hash } of hashed) {
    if (seen.has(hash)) {
      plan.rows.push({ record, contentHash: hash, outcome: 'DUPLICATE' });
      continue;
    }
    seen.add(hash);

    const assessment = assessRecord(record, context);
    const problems = [...assessment.problems, ...compareWithOthers(id, assessment)];
    if (problems.length > 0 || !assessment.result) {
      const { mayBeCritical } = assessment;
      plan.rows.push({ record, contentHash: hash, outcome: 'HELD', problems, mayBeCritical });
      continue;
    }

    const { result } = assessment;
    const { patient } = result;
    if (!patients.has(patient.nhsNumber)) {
      plan.newPatients.push(patient);
      patients.set(patient.nhsNumber, {
        birthDate: patient.birthDate,
        searchName: toSearchName(`${patient.givenName} ${patient.familyName}`),
      });
    }
    const key = repeatKeyOf(result);
    if (repeats.has(key)) result.notes.push('NOTE_POSSIBLE_REPEAT');
    repeats.add(key);
    plan.rows.push({ record, contentHash: hash, outcome: 'IMPORTED', result });
  }
  return plan;
}
