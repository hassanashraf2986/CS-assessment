import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildClinicalConfig, type ClinicalConfig } from '../domain/clinical-config.js';

const CONFIG_FOLDER = new URL('../../../../config/', import.meta.url);

/** Clinical settings, plus a fingerprint that identifies the exact reference range file. */
export interface ClinicalSettings {
  config: ClinicalConfig;
  rangesSha256: Buffer;
}

/** Clinical settings together with the stored copy of the ranges they came from. */
export interface ActiveClinicalSettings extends ClinicalSettings {
  rangeSetId: string;
}

/** Injection token for {@link ActiveClinicalSettings}. */
export const CLINICAL_SETTINGS = Symbol('CLINICAL_SETTINGS');

/**
 * Reads the clinical settings files from the config folder and checks them.
 *
 * @returns Settings that are safe to use.
 * @throws Error if a file is missing, damaged or inconsistent.
 */
export function readClinicalSettings(): ClinicalSettings {
  const read = (name: string): Buffer => readFileSync(new URL(name, CONFIG_FOLDER));
  const parse = (file: Buffer): unknown => JSON.parse(file.toString('utf8'));
  const ranges = read('reference_ranges.json');
  return {
    config: buildClinicalConfig(
      parse(ranges),
      parse(read('tests.json')),
      parse(read('plausible_limits.json')),
    ),
    rangesSha256: createHash('sha256').update(ranges).digest(),
  };
}
