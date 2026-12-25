import { readFileSync } from 'node:fs';
import { FILE_REJECT_CODES, NOTE_MESSAGES, REASON_CODES } from './reason-codes.js';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('docs/VALIDATION.md', () => {
  const documented = new Set(
    [...read('../../../../docs/VALIDATION.md').matchAll(/^\| `([A-Z0-9_]+)` \|/gmu)].map(
      ([, code]) => code,
    ),
  );
  const inCode = [...FILE_REJECT_CODES, ...REASON_CODES, ...Object.keys(NOTE_MESSAGES)];

  it('describes every code the portal uses', () => {
    expect(inCode.filter((code) => !documented.has(code))).toEqual([]);
  });

  it('describes nothing that the portal does not do', () => {
    // This warning is stored on the patient, not as a note on the result.
    documented.delete('NOTE_IDENTITY_DISPUTED');
    expect([...documented].filter((code) => !inCode.includes(code as string))).toEqual([]);
  });
});

it('every reason code has at least one test', () => {
  const tests = ['assess-record', 'plan-import', 'parsers/parse-lab-file']
    .map((name) => read(`./${name}.spec.ts`))
    .join('\n');
  const codes = [...REASON_CODES, ...FILE_REJECT_CODES];
  expect(codes.filter((code) => !tests.includes(`'${code}'`))).toEqual([]);
});
