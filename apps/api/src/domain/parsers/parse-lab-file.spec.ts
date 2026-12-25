import {
  labAFile,
  labARow,
  labBFile,
  labBReport,
  labCFile,
  labCRow,
} from '../../../test/lab-files.js';
import { parseLabFile } from './parse-lab-file.js';

/** Reads a file that must be accepted. */
function read(file: Buffer) {
  const parsed = parseLabFile(file);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed;
}

describe('recognising the lab', () => {
  it('uses the contents of the file', () => {
    expect(read(labAFile(labARow())).profile.lab).toBe('LAB_A');
    expect(read(labBFile(labBReport())).profile.lab).toBe('LAB_B');
    expect(read(labCFile(labCRow())).profile.lab).toBe('LAB_C');
  });

  it('accepts columns in a different order', () => {
    const file = Buffer.from(
      'unit,result_id,nhs_number,patient_name,date_of_birth,test_code,test_name,result,collected_date\n' +
        'mmol/L,A-1,9990000107,Alex Example,09/04/1980,K,Potassium,4.4,01/12/2026\n',
    );
    expect(read(file).records[0]?.values).toMatchObject({ unit: 'mmol/L', value: '4.4' });
  });
});

describe('rejecting a whole file', () => {
  const heading = labAFile().toString();
  it.each([
    ['nothing in it', Buffer.from(''), 'FILE_EMPTY'],
    ['only spaces', Buffer.from(' \n \n'), 'FILE_EMPTY'],
    ['only headings', labAFile(), 'FILE_EMPTY'],
    ['no reports', labBFile(), 'FILE_EMPTY'],
    ['an Excel file with a .csv name', Buffer.from('PK\u0003\u0004rest'), 'FILE_TYPE'],
    ['zero bytes', Buffer.from([65, 0, 66]), 'FILE_TYPE'],
    ['an old character set', Buffer.from('result_id\nZo\xEB', 'latin1'), 'FILE_ENCODING'],
    ['a missing column', Buffer.from(heading.replace(',unit', '')), 'FILE_LAYOUT_UNKNOWN'],
    ['a repeated column', Buffer.from(heading.replace('unit', 'result')), 'FILE_LAYOUT_UNKNOWN'],
    ['semicolons', Buffer.from(heading.replaceAll(',', ';')), 'FILE_LAYOUT_UNKNOWN'],
    ['another JSON layout', Buffer.from('{"laboratory":"Lab X"}'), 'FILE_LAYOUT_UNKNOWN'],
    ['JSON cut off', labBFile(labBReport()).subarray(0, 200), 'FILE_DAMAGED'],
    ['a quote never closed', labCFile('C1,"EXAMPLE, Alex,04/09/1980', labCRow()), 'FILE_DAMAGED'],
    [
      'lines joined by a missing quote',
      labCFile(labCRow({ name: '"EXAMPLE, Alex' }), labCRow({ id: 'C2' })),
      'FILE_DAMAGED',
    ],
    ['too many records', labAFile(...Array<string>(10_001).fill('x')), 'FILE_TOO_LARGE'],
    ['more than 5 MB', Buffer.alloc(5 * 1024 * 1024 + 1, 'a'), 'FILE_TOO_LARGE'],
  ])('%s', (_name, file, code) => {
    expect(parseLabFile(file)).toMatchObject({ ok: false, code });
  });
});

describe('keeping every record', () => {
  it('keeps a line with an extra comma whole, instead of shifting its columns', () => {
    const line = labARow({ name: 'Example, Alex' });
    const [record] = read(labAFile(line)).records;
    expect(record).toMatchObject({ resultId: 'A-1', raw: line, fields: null });
    expect(record?.problems[0]?.code).toBe('COLUMN_COUNT');
  });

  it('keeps repeated headings and total lines, and ignores blank lines', () => {
    const heading = labAFile().toString().trim();
    const { records } = read(labAFile(labARow(), '', heading, 'Total: 1'));
    expect(records.map((record) => record.problems[0]?.code)).toEqual([
      undefined,
      'NOT_A_RESULT',
      'NOT_A_RESULT',
    ]);
  });

  it('keeps a Lab B report that has no patient, no results or the wrong shape', () => {
    const { records } = read(
      labBFile(labBReport({}, { patient: null }), labBReport({}, { observations: [] }), 'text'),
    );
    expect(records.map((record) => record.problems[0]?.code)).toEqual(Array(3).fill('FIELD_TYPE'));
    expect(records.map((record) => record.rowNumber)).toEqual([1, 2, 3]);
  });

  it('refuses a list or object where a value should be', () => {
    const [record] = read(labBFile(labBReport({ value: [4.4] }))).records;
    expect(record?.problems).toMatchObject([{ code: 'FIELD_TYPE', field: 'value' }]);
  });
});

describe('keeping values exactly as sent', () => {
  it('does not turn 4.0 into 4 or lose digits', () => {
    const text = labBFile(labBReport({ value: 'X' })).toString();
    const [record] = read(Buffer.from(text.replace('"X"', '4.0'))).records;
    expect(record?.values?.value).toBe('4.0');
    expect(record?.raw).toContain('"value":4.0');
  });

  it('puts names from both layouts into the same form', () => {
    const names = (file: Buffer) => {
      const values = read(file).records[0]?.values;
      return [values?.givenName, values?.familyName];
    };
    expect(names(labAFile(labARow({ name: "  Siân   O'Neill " })))).toEqual(['Siân', "O'Neill"]);
    expect(names(labCFile(labCRow({ name: `"O'NEILL, Siân"` })))).toEqual(['Siân', "O'Neill"]);
  });
});
