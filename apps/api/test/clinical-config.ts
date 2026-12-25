import { readFileSync } from 'node:fs';
import { buildClinicalConfig } from '../src/domain/clinical-config.js';

const read = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../config/${name}`, import.meta.url), 'utf8'));

/** The real clinical settings, so the tests check what the portal will actually use. */
export const clinicalConfig = buildClinicalConfig(
  read('reference_ranges.json'),
  read('tests.json'),
  read('plausible_limits.json'),
);
