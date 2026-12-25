import { parse } from 'csv-parse/sync';
import type { Problem } from '../reason-codes.js';
import { tidy, toLookupKey } from '../text.js';
import { splitFamilyFirstName, splitFullName } from './names.js';
import type {
  LabProfile,
  ParsedFile,
  RejectedFile,
  SourceFields,
  SourceRecord,
  SourceValues,
} from './source-record.js';

/** Describes one CSV layout: its headings, and how they map to our common fields. */
interface CsvLayout {
  profile: LabProfile;
  headings: string[];
  idHeading: string;
  toValues: (row: SourceFields) => SourceValues;
}

const LAYOUTS: CsvLayout[] = [
  {
    profile: { lab: 'LAB_A', name: 'Lab A', dateOrder: 'DMY', thousandsCommas: false },
    headings: [
      'result_id',
      'nhs_number',
      'patient_name',
      'date_of_birth',
      'test_code',
      'test_name',
      'result',
      'unit',
      'collected_date',
    ],
    idHeading: 'result_id',
    toValues: (row) => ({
      ...splitFullName(row.patient_name ?? ''),
      reportId: null,
      nhsNumber: row.nhs_number ?? null,
      birthDate: row.date_of_birth ?? null,
      testCode: row.test_code ?? null,
      testName: row.test_name ?? null,
      value: row.result ?? null,
      unit: row.unit ?? null,
      collected: row.collected_date ?? null,
      labFlag: null,
    }),
  },
  {
    profile: { lab: 'LAB_C', name: 'Lab C', dateOrder: 'MDY', thousandsCommas: true },
    headings: [
      'Accession No',
      'Patient',
      'DOB',
      'NHS No',
      'Analyte',
      'Value',
      'Units',
      'Collected',
    ],
    idHeading: 'Accession No',
    toValues: (row) => ({
      ...splitFamilyFirstName(row.Patient ?? ''),
      reportId: null,
      nhsNumber: row['NHS No'] ?? null,
      birthDate: row.DOB ?? null,
      testCode: null,
      testName: row.Analyte ?? null,
      value: row.Value ?? null,
      unit: row.Units ?? null,
      collected: row.Collected ?? null,
      labFlag: null,
    }),
  },
];

const SUMMARY_LINE = /^(grand )?(totals?|records?|count|end( of file)?|eof|footer)\b/iu;

/** Finds the lab whose headings all appear exactly once, in any order. */
function findLayout(headings: string[]): CsvLayout | undefined {
  const keys = headings.map(toLookupKey).sort();
  return LAYOUTS.find((layout) => {
    const expected = layout.headings.map(toLookupKey).sort();
    return keys.length === expected.length && keys.every((key, index) => key === expected[index]);
  });
}

/** Reads one line. Lines with the wrong number of columns are kept whole and never re-aligned. */
function readRow(
  layout: CsvLayout,
  headings: string[],
  cells: string[],
  raw: string,
  rowNumber: number,
): SourceRecord {
  const problem = (code: Problem['code'], message: string): SourceRecord => ({
    rowNumber,
    resultId: code === 'COLUMN_COUNT' ? tidy(cells[0] ?? '') || null : null,
    raw,
    fields: null,
    values: null,
    problems: [{ code, field: 'record', message }],
  });

  if (cells.map(toLookupKey).join() === headings.map(toLookupKey).join()) {
    return problem('NOT_A_RESULT', 'This line repeats the column headings.');
  }
  if (cells.length !== headings.length) {
    return SUMMARY_LINE.test(cells[0] ?? '')
      ? problem('NOT_A_RESULT', 'This line looks like a total or summary, not a result.')
      : problem(
          'COLUMN_COUNT',
          `This line has ${cells.length} columns but the file has ${headings.length}. ` +
            'A comma inside a name is the usual cause.',
        );
  }

  const fields: SourceFields = {};
  for (const [index, heading] of headings.entries()) {
    // Use our spelling of the heading, so different capitals in the file do not matter.
    const known = layout.headings.find((name) => toLookupKey(name) === toLookupKey(heading));
    fields[known ?? heading] = cells[index] ?? null;
  }
  return {
    rowNumber,
    resultId: tidy(fields[layout.idHeading] ?? '') || null,
    raw,
    fields,
    values: layout.toValues(fields),
    problems: [],
  };
}

/**
 * Reads a CSV file from Lab A or Lab C. The lab is recognised by its headings.
 *
 * @param text - The file's text, without a byte order mark.
 * @returns Every line as a record, or the reason the file was rejected.
 */
export function parseCsv(text: string): ParsedFile | RejectedFile {
  let lines: { record: string[]; raw: string }[];
  try {
    lines = parse(text, {
      raw: true,
      relax_column_count: true,
      relax_quotes: true,
      skip_records_with_empty_values: true,
    }) as unknown as { record: string[]; raw: string }[];
  } catch {
    return {
      ok: false,
      code: 'FILE_DAMAGED',
      message: 'The file is damaged. A quotation mark may be missing, or the file was cut off.',
    };
  }

  const headings = lines[0]?.record.map(tidy);
  const layout = headings && findLayout(headings);
  if (!headings || !layout) {
    return {
      ok: false,
      code: 'FILE_LAYOUT_UNKNOWN',
      message: "The column headings do not match Lab A or Lab C. Check that it is the lab's file.",
    };
  }

  const body = lines.slice(1);
  // None of these layouts has text over several lines. If one appears, a missing quotation mark
  // has joined records together, and counting them would be wrong.
  if (body.some((line) => line.record.some((cell) => /[\r\n]/u.test(cell)))) {
    return {
      ok: false,
      code: 'FILE_DAMAGED',
      message: 'A quotation mark is missing, so some lines have run together.',
    };
  }

  return {
    ok: true,
    profile: layout.profile,
    exportedAt: null,
    records: body.map((line, index) =>
      readRow(layout, headings, line.record, line.raw.replace(/[\r\n]+$/u, ''), index + 1),
    ),
  };
}
