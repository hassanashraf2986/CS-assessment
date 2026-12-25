import {
  labAFile,
  labARow,
  labBFile,
  labBReport,
  labCFile,
  labCRow,
} from '../../test/lab-files.js';
import { toLabFieldNames } from './lab-field-names.js';
import { parseLabFile } from './parsers/parse-lab-file.js';

const OUR_NAMES = [
  'resultId',
  'nhsNumber',
  'name',
  'birthDate',
  'test',
  'value',
  'unit',
  'collected',
];

it.each([
  ['LAB_A', labAFile(labARow())],
  ['LAB_B', labBFile(labBReport())],
  ['LAB_C', labCFile(labCRow())],
] as const)('uses names that really exist in a %s file', (lab, file) => {
  const parsed = parseLabFile(file);
  if (!parsed.ok) throw new Error(parsed.message);
  const sent = Object.keys(parsed.records[0]?.fields ?? {});
  expect(sent).toEqual(expect.arrayContaining(toLabFieldNames(lab, OUR_NAMES)));
});

it('keeps names that are not ours', () => {
  expect(toLabFieldNames('LAB_B', ['labFlag', 'record', 'record'])).toEqual(['labFlag', 'record']);
});
