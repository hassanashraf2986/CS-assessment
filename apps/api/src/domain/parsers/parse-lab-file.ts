import { parseCsv } from './csv-labs.js';
import { parseLabB } from './lab-b.js';
import type { ParsedFile, RejectedFile } from './source-record.js';

/** Largest file accepted, in bytes. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Most records accepted in one file. */
export const MAX_RECORDS = 10_000;

const reject = (code: RejectedFile['code'], message: string): RejectedFile => ({
  ok: false,
  code,
  message,
});

/**
 * Reads an uploaded file and works out which lab sent it from its contents. The file name is
 * not used, because a wrong name could cause days and months to be swapped.
 *
 * @param file - The uploaded bytes.
 * @returns The lab and every record in the file, or the reason the file was rejected.
 */
export function parseLabFile(file: Buffer): ParsedFile | RejectedFile {
  if (file.length > MAX_FILE_BYTES) {
    return reject('FILE_TOO_LARGE', 'The file is larger than 5 MB.');
  }

  // Excel, PDF and other binary files contain zero bytes or start with a known signature.
  const start = file.subarray(0, 4).toString('latin1');
  if (start.startsWith('PK') || start === '%PDF' || file.includes(0)) {
    return reject(
      'FILE_TYPE',
      'This is not a CSV or JSON file. Ask the lab for the original file.',
    );
  }

  let text: string;
  try {
    // This also removes a byte order mark at the start of the file.
    text = new TextDecoder('utf-8', { fatal: true }).decode(file);
  } catch {
    return reject(
      'FILE_ENCODING',
      'The file is not saved as UTF-8, so names with accents would be damaged.',
    );
  }
  if (text.trim() === '') return reject('FILE_EMPTY', 'The file is empty.');

  const parsed = /^\s*[[{]/u.test(text) ? parseLabB(text) : parseCsv(text);
  if (!parsed.ok) return parsed;
  if (parsed.records.length === 0) {
    return reject('FILE_EMPTY', 'The file contains headings but no results.');
  }
  if (parsed.records.length > MAX_RECORDS) {
    return reject('FILE_TOO_LARGE', 'The file has more than 10,000 records.');
  }
  return parsed;
}
