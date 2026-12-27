import { clinicalConfig } from '../../test/clinical-config.js';
import {
  labAFile,
  labARow,
  labBFile,
  labBReport,
  labCFile,
  labCRow,
} from '../../test/lab-files.js';
import { type Assessment } from './assess-record.js';
import { parseLabFile } from './parsers/parse-lab-file.js';
import { planImport } from './plan-import.js';
import type { LabResult } from './lab-result.js';

const NOW = new Date('2026-12-25T12:00:00Z');
const NOTHING_STORED = {
  receivedHashes: new Set<string>(),
  importedResultIds: new Set<string>(),
  openConflictIds: new Set<string>(),
  patients: new Map(),
  repeatKeys: new Set<string>(),
};

/** Checks the first record of a file from start to finish. */
function assess(file: Buffer): Pick<Assessment, 'mayBeCritical'> & {
  codes: string[];
  result: LabResult | null;
} {
  const parsed = parseLabFile(file);
  if (!parsed.ok) throw new Error(parsed.message);
  const [row] = planImport(parsed, NOTHING_STORED, clinicalConfig, NOW).rows;
  if (row?.outcome === 'IMPORTED') return { codes: [], mayBeCritical: false, result: row.result };
  if (row?.outcome === 'HELD') {
    const codes = row.problems.map((problem) => problem.code);
    return { codes, mayBeCritical: row.mayBeCritical, result: null };
  }
  throw new Error('Unexpected outcome');
}

describe('records that are safe', () => {
  it('turns a US-style Lab C record into the documented format', () => {
    const { result } = assess(
      labCFile(
        labCRow({
          id: 'T9001',
          test: 'GLUCOSE',
          value: '40',
          unit: 'mg/dL',
          collected: '12/05/2026',
        }),
      ),
    );
    // This is the example in docs/DATA-FORMAT.md.
    expect(result).toEqual({
      schemaVersion: '1.0',
      source: { lab: 'LAB_C', resultId: 'T9001', reportId: null, rowNumber: 1 },
      patient: {
        nhsNumber: '9990000107',
        familyName: 'Example',
        givenName: 'Alex',
        birthDate: '1980-04-09',
      },
      test: { code: 'GLU', name: 'Glucose (fasting)' },
      collected: { date: '2026-12-05', dateTime: null },
      value: { comparator: null, number: '2.220296', unit: 'mmol/L' },
      original: {
        test: 'GLUCOSE',
        value: '40',
        unit: 'mg/dL',
        collected: '12/05/2026',
        labFlag: null,
      },
      conversion: { rule: 'GLU_MG_DL', factor: '0.0555074' },
      flag: { level: 'CRITICAL', direction: 'LOW', rangeVersion: '1.0' },
      notes: ['NOTE_FASTING_NOT_STATED'],
    });
  });

  it.each([
    ['CREAT', '5.2', 'mg/dL', '459.68', 'CRITICAL'],
    ['HGB', '12.0', 'g/dL', '120', 'NORMAL'],
    ['HGB', '6.4', 'g/dL', '64', 'CRITICAL'],
    ['CRP', '1.2', 'mg/dL', '12', 'ABNORMAL'],
    ['PLT', '"1,250"', 'K/uL', '1250', 'CRITICAL'],
    ['TSH', '1.8', 'uIU/mL', '1.8', 'NORMAL'],
    ['NA+', '144', 'mEq/L', '144', 'NORMAL'],
  ])('converts %s of %s %s to %s (%s)', (test, value, unit, number, level) => {
    const { result } = assess(labCFile(labCRow({ test, value, unit })));
    expect(result).toMatchObject({ value: { number }, flag: { level } });
  });

  it('ignores untidy spacing, capitals and the two micro signs', () => {
    const untidy = labARow({ name: ' Alex  Example ', code: ' crp ', test: 'C-reactive protein' });
    expect(assess(labAFile(untidy.replace('mmol/L', ' MG/L '))).result?.test.code).toBe('CRP');
    for (const unit of ['umol/L', '\u00B5mol/L', '\u03BCmol/L']) {
      const file = labBFile(labBReport({ test: 'Creatinine', value: 104, units: unit }));
      expect(assess(file).result?.flag.level).toBe('NORMAL');
    }
  });

  it('does not trust the flag sent by the lab', () => {
    const { result } = assess(labBFile(labBReport({ value: 6.8, labFlag: 'N' })));
    expect(result?.flag).toMatchObject({ level: 'CRITICAL', direction: 'HIGH' });
    expect(result?.notes).toEqual(['NOTE_LAB_FLAG_DIFFERS']);
  });

  it.each([
    [5.9, 'HH', 'the lab says critical and we say abnormal'],
    [2.9, 'LL', 'the lab says critical and we say abnormal'],
    [5.9, 'L', 'the direction is different'],
    [4.2, 'A', 'the flag is one we do not know, and we say normal'],
  ])('notes when %s is marked %s, because %s', (value, labFlag) => {
    const { result } = assess(labBFile(labBReport({ value, labFlag })));
    expect(result?.notes).toEqual(['NOTE_LAB_FLAG_DIFFERS']);
  });

  it.each([
    [5.9, 'H'],
    [6.8, 'HH'],
    [2.1, 'LL'],
    [6.8, 'A'],
    [4.2, null],
  ])('adds no note when %s is marked %s', (value, labFlag) => {
    expect(assess(labBFile(labBReport({ value, labFlag }))).result?.notes).toEqual([]);
  });

  it('notes a sample more than a year old', () => {
    const { result } = assess(labAFile(labARow({ collected: '01/12/2025' })));
    expect(result?.notes).toEqual(['NOTE_OLD_RESULT']);
  });
});

describe('records that are held', () => {
  const a = (changes: Parameters<typeof labARow>[0]) => labAFile(labARow(changes));
  const b = (...changes: Parameters<typeof labBReport>) => labBFile(labBReport(...changes));
  const patient = labBReport().patient as object;

  it.each([
    ['COLUMN_COUNT', a({ name: 'Example, Alex' })],
    ['FIELD_TYPE', b({ labFlag: ['N'] })],
    ['RESULT_ID_MISSING', a({ id: '' })],
    ['NOT_A_RESULT', labAFile('Total,1')],
    ['TEXT_DAMAGED', a({ name: 'ZoÃ« Example' })],
    ['NHS_MISSING', a({ nhs: '' })],
    ['NHS_FORMAT', a({ nhs: '9.99E+09' })],
    ['NHS_CHECK_DIGIT', a({ nhs: '9990000108' })],
    ['NHS_PLACEHOLDER', a({ nhs: '9999999999' })],
    ['NAME_UNREADABLE', a({ name: 'Alex' })],
    ['DOB_INVALID', a({ dob: '' })],
    ['DOB_INVALID', a({ dob: '01/01/1890' })],
    ['DOB_INVALID', a({ dob: '01/01/2027' })],
    ['PATIENT_UNDER_18', a({ dob: '02/12/2008' })],
    ['TEST_NO_RANGE', a({ code: 'VITD', test: 'Vitamin D' })],
    ['TEST_NAME_CONFLICT', a({ code: 'K', test: 'Sodium' })],
    ['UNIT_MISSING', b({ units: null })],
    ['UNIT_UNKNOWN', a({ unit: 'mg/dL' })],
    ['VALUE_MISSING', a({ value: '' })],
    ['SAMPLE_UNUSABLE', a({ value: 'HAEMOLYSED' })],
    ['RESULT_PENDING', a({ value: 'PENDING' })],
    ['VALUE_NOT_NUMBER', a({ value: '4.2-4.8' })],
    ['VALUE_NEGATIVE', b({ value: -3.4 })],
    ['VALUE_FORMAT', b({ value: '4,4' })],
    ['VALUE_IMPLAUSIBLE', a({ code: 'HGB', test: 'Haemoglobin', value: '14.1', unit: 'g/L' })],
    ['COMPARATOR_UNCLEAR', a({ value: '<5.0' })],
    ['DATE_MISSING', a({ collected: '' })],
    ['DATE_IMPOSSIBLE', a({ collected: '31/11/2026' })],
    ['DATE_FORMAT', a({ collected: '01/12/26' })],
    ['DATE_IN_FUTURE', a({ collected: '08/12/2027' })],
    ['DATE_IN_FUTURE', b({}, { collectedAt: '2026-12-15T06:00:01Z' })],
    ['DATE_BEFORE_BIRTH', a({ collected: '01/12/1979' })],
    ['DATE_ORDER_SUSPECT', a({ dob: '13/04/1980', collected: '12/25/2026' })],
    ['TEXT_DAMAGED', b({}, { patient: { ...patient, givenName: 'Al\u0000ex' } })],
  ])('%s', (code, file) => {
    expect(assess(file).codes).toEqual([code]);
  });

  it('lists every problem, not only the first', () => {
    const { codes } = assess(a({ nhs: '', value: '', collected: '31/11/2026' }));
    expect(codes).toEqual(['NHS_MISSING', 'DATE_IMPOSSIBLE', 'VALUE_MISSING']);
  });

  it('marks a held record as urgent if its number would be critical', () => {
    expect(assess(a({ nhs: '', value: '7.2' })).mayBeCritical).toBe(true);
    expect(assess(a({ unit: '', value: '7.2' })).mayBeCritical).toBe(true);
    expect(assess(a({ value: '<5.0' })).mayBeCritical).toBe(true);
    expect(assess(a({ nhs: '', value: '4.4' })).mayBeCritical).toBe(false);
  });

  it.each([
    ['7.0*', true],
    ['7.0 H', true],
    ['7,0', true],
    ['7.1 mmol/L', true],
    ['7.1 (PENDING)', true],
    ['.5', true],
    ['4.4*', false],
    ['4,4', false],
    ['-7.0', false],
    ['See note 7', false],
  ])('decides if "%s" is urgent, although it cannot be imported: %s', (value, urgent) => {
    const { mayBeCritical, result } = assess(b({ value }));
    expect({ mayBeCritical, result }).toEqual({ mayBeCritical: urgent, result: null });
  });
});
