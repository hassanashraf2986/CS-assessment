import { clinicalConfig } from '../../test/clinical-config.js';
import { labAFile, labARow, labBFile, labBReport, NHS } from '../../test/lab-files.js';
import { parseLabFile } from './parsers/parse-lab-file.js';
import { type ExistingRecords, hashContent, planImport, repeatKey } from './plan-import.js';

const NOW = new Date('2026-12-25T12:00:00Z');

function plan(file: Buffer, stored: Partial<ExistingRecords> = {}) {
  const parsed = parseLabFile(file);
  if (!parsed.ok) throw new Error(parsed.message);
  const existing: ExistingRecords = {
    receivedHashes: new Set(),
    importedResultIds: new Set(),
    openConflictIds: new Set(),
    patients: new Map(),
    repeatKeys: new Set(),
    ...stored,
  };
  const result = planImport(parsed, existing, clinicalConfig, NOW);
  const outcomes = result.rows.map((row) =>
    row.outcome === 'HELD' ? row.problems.map((problem) => problem.code).join() : row.outcome,
  );
  return { ...result, outcomes };
}

describe('repeated records', () => {
  it('imports an identical line once, even if its spacing differs', () => {
    const { outcomes } = plan(labAFile(labARow(), labARow(), labARow({ unit: ' mmol/L ' })));
    expect(outcomes).toEqual(['IMPORTED', 'DUPLICATE', 'DUPLICATE']);
  });

  it('holds both versions when one ID has two values, because either could be right', () => {
    const result = plan(labAFile(labARow({ value: '4.2' }), labARow({ value: '7.2' })));
    expect(result.outcomes).toEqual(['RESULT_CONFLICT', 'RESULT_CONFLICT']);
    expect(result.rows.map((row) => row.outcome === 'HELD' && row.mayBeCritical)).toEqual([
      false,
      true,
    ]);
    expect(result.newPatients).toEqual([]);
  });

  it('holds a changed version of an imported result and marks the old one as disputed', () => {
    const file = labAFile(labARow({ value: '7.2' }));
    const result = plan(file, { importedResultIds: new Set(['A-1']) });
    expect(result.outcomes).toEqual(['RESULT_CHANGED']);
    expect([...result.disputedResultIds]).toEqual(['A-1']);
  });

  it('holds more records for an ID while its conflict is still open', () => {
    const { outcomes } = plan(labAFile(labARow()), { openConflictIds: new Set(['A-1']) });
    expect(outcomes).toEqual(['CONFLICT_OPEN']);
  });

  it('recognises a record received in an earlier file', () => {
    const file = labAFile(labARow());
    const parsed = parseLabFile(file);
    const [record] = parsed.ok ? parsed.records : [];
    if (!record) throw new Error('No record');
    const receivedHashes = new Set([hashContent('LAB_A', record)]);
    expect(plan(file, { receivedHashes }).outcomes).toEqual(['DUPLICATE']);
  });

  it('imports the same value under a new ID, with a note', () => {
    const { rows } = plan(labAFile(labARow(), labARow({ id: 'A-2' })));
    const notes = rows.map((row) => row.outcome === 'IMPORTED' && row.result.notes);
    expect(notes).toEqual([[], ['NOTE_POSSIBLE_REPEAT']]);
    const key = repeatKey({
      nhsNumber: NHS.alex,
      testCode: 'K',
      collected: '2026-12-01',
      comparator: null,
      number: '4.4',
    });
    const later = plan(labAFile(labARow({ id: 'A-3' })), { repeatKeys: new Set([key]) });
    expect(later.rows[0]).toMatchObject({ result: { notes: ['NOTE_POSSIBLE_REPEAT'] } });
  });
});

describe('patient identity', () => {
  it('creates a patient once and accepts the same name in another form', () => {
    const result = plan(
      labAFile(labARow({ name: "Siân O'Neill" }), labARow({ id: 'A-2', name: 'SIAN O’NEILL' })),
    );
    expect(result.outcomes).toEqual(['IMPORTED', 'IMPORTED']);
    expect(result.newPatients).toHaveLength(1);
  });

  it('holds a different date of birth or name, and warns about the patient', () => {
    const result = plan(
      labAFile(
        labARow(),
        labARow({ id: 'A-2', dob: '10/04/1980' }),
        // A twin has the same date of birth and family name.
        labARow({ id: 'A-3', name: 'Sam Example' }),
      ),
    );
    expect(result.outcomes).toEqual(['IMPORTED', 'PATIENT_DOB_MISMATCH', 'PATIENT_NAME_MISMATCH']);
    expect([...result.disputedNhsNumbers]).toEqual([NHS.alex]);
  });

  it('does not create a patient from a record that is held', () => {
    const { newPatients } = plan(labAFile(labARow({ value: 'PENDING' })));
    expect(newPatients).toEqual([]);
  });
});

describe('a lab that changes its date order', () => {
  it('holds every line that could be read two ways, and imports the certain ones', () => {
    const { outcomes } = plan(
      labAFile(
        labARow({ dob: '13/04/1980', collected: '12/25/2026' }),
        labARow({ id: 'A-2', nhs: NHS.sam, name: 'Sam Test', dob: '13/04/1980' }),
        labARow({
          id: 'A-3',
          nhs: NHS.kim,
          name: 'Kim Test',
          dob: '13/04/1980',
          collected: '20/12/2026',
        }),
      ),
    );
    expect(outcomes).toEqual(['DATE_ORDER_SUSPECT', 'DATE_ORDER_SUSPECT', 'IMPORTED']);
  });
});

it('accounts for every record in the file', () => {
  const file = labBFile(labBReport(), labBReport({ observationId: 'B2', value: null }), 'text');
  expect(plan(file).outcomes).toEqual(['IMPORTED', 'VALUE_MISSING', 'FIELD_TYPE']);
});
