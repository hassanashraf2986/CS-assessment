import { existsSync, readFileSync } from 'node:fs';
import { clinicalConfig } from '../../test/clinical-config.js';
import { parseLabFile } from './parsers/parse-lab-file.js';
import { type ExistingRecords, planImport, type PlannedRow } from './plan-import.js';
import { toSearchName } from './text.js';

const folder = new URL('../../../../sample-data/', import.meta.url);
const files = ['lab_a_results.csv', 'lab_b_results.json', 'lab_c_results.csv'];
const available = files.every((name) => existsSync(new URL(name, folder)));

/**
 * Compares the portal's decisions with the list in PLAN.md, which was worked out by hand first.
 * The supplied files are treated as patient data and stay out of Git, so this only runs where
 * they have been copied into sample-data/.
 */
describe.skipIf(!available)('the supplied sample files, in the order A, B, C', () => {
  const rows: PlannedRow[] = [];
  const patients = new Map<string, { birthDate: string; searchName: string }>();
  let disputed = 0;

  beforeAll(() => {
    for (const name of files) {
      const parsed = parseLabFile(readFileSync(new URL(name, folder)));
      if (!parsed.ok) throw new Error(parsed.message);
      const existing: ExistingRecords = {
        receivedHashes: new Set(),
        importedResultIds: new Set(),
        openConflictIds: new Set(),
        patients,
        repeatKeys: new Set(),
      };
      const plan = planImport(parsed, existing, clinicalConfig, new Date('2026-12-25T12:00:00Z'));
      rows.push(...plan.rows);
      disputed += plan.disputedNhsNumbers.size;
      for (const patient of plan.newPatients) {
        const searchName = toSearchName(`${patient.givenName} ${patient.familyName}`);
        patients.set(patient.nhsNumber, { birthDate: patient.birthDate, searchName });
      }
    }
  });

  const flagged = (level: string): (string | null)[] =>
    rows
      .filter((row) => row.outcome === 'IMPORTED' && row.result.flag.level === level)
      .map((row) => row.record.resultId);

  it('accounts for all 64 records', () => {
    const count = (outcome: string) => rows.filter((row) => row.outcome === outcome).length;
    expect([rows.length, count('IMPORTED'), count('HELD'), count('DUPLICATE')]).toEqual([
      64, 46, 16, 2,
    ]);
  });

  it('flags the expected results', () => {
    expect(flagged('CRITICAL').join(' ')).toBe(
      'A-1008 A-1015 A-1019 B003 B004 B006 B011 B018 C7003 C7005 C7007 C7009 C7016',
    );
    expect(flagged('ABNORMAL').join(' ')).toBe(
      'A-1003 A-1004 A-1005 A-1007 A-1014 B005 B009 B012 B015 C7010 C7012 C7014',
    );
    expect(flagged('NORMAL')).toHaveLength(21);
  });

  it('holds the expected records, each for the right reason', () => {
    const held = rows.flatMap((row) =>
      row.outcome === 'HELD'
        ? [`${row.record.resultId} ${row.problems.map((problem) => problem.code).join('+')}`]
        : [],
    );
    expect(held).toEqual([
      'A-1012 RESULT_CONFLICT',
      'A-1012 RESULT_CONFLICT',
      'A-1013 NHS_MISSING',
      'A-1016 SAMPLE_UNUSABLE',
      'A-1018 DATE_IMPOSSIBLE',
      'A-1020 DATE_IN_FUTURE',
      'A-1021 COLUMN_COUNT',
      'A-1022 VALUE_IMPLAUSIBLE',
      'A-1023 TEST_NO_RANGE',
      'A-1025 VALUE_MISSING',
      'B010 VALUE_MISSING',
      'B013 PATIENT_DOB_MISMATCH',
      'B014 NHS_CHECK_DIGIT',
      'B017 UNIT_MISSING',
      'B019 VALUE_NEGATIVE',
      'C7015 RESULT_PENDING',
    ]);
    expect(disputed).toBe(1);
  });

  it('puts two held records first because they may be critical', () => {
    const urgent = rows.filter((row) => row.outcome === 'HELD' && row.mayBeCritical);
    expect(urgent.map((row) => row.record.resultId)).toEqual(['A-1012', 'A-1022']);
  });
});
