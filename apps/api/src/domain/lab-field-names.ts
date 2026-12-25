import type { LabCode } from './parsers/source-record.js';

/** What each lab calls the fields that our reasons mention. */
const LAB_FIELD_NAMES: Record<LabCode, Record<string, string[]>> = {
  LAB_A: {
    resultId: ['result_id'],
    nhsNumber: ['nhs_number'],
    name: ['patient_name'],
    birthDate: ['date_of_birth'],
    test: ['test_code', 'test_name'],
    value: ['result'],
    unit: ['unit'],
    collected: ['collected_date'],
  },
  LAB_B: {
    resultId: ['observationId'],
    nhsNumber: ['nhsNumber'],
    name: ['familyName', 'givenName'],
    birthDate: ['birthDate'],
    test: ['test'],
    value: ['value'],
    unit: ['units'],
    collected: ['collectedAt'],
  },
  LAB_C: {
    resultId: ['Accession No'],
    nhsNumber: ['NHS No'],
    name: ['Patient'],
    birthDate: ['DOB'],
    test: ['Analyte'],
    value: ['Value'],
    unit: ['Units'],
    collected: ['Collected'],
  },
};

/**
 * Translates our field names into the lab's own, so staff can see which part of the original
 * record caused a problem.
 *
 * @param lab - The lab that sent the record.
 * @param fields - Field names from the reasons a record was held.
 * @returns The lab's names for them. Names that are already the lab's own are kept.
 */
export function toLabFieldNames(lab: LabCode, fields: string[]): string[] {
  return [...new Set(fields.flatMap((field) => LAB_FIELD_NAMES[lab][field] ?? [field]))];
}
