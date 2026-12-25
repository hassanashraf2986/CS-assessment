/** Builds small lab files for tests. Every patient here is made up. */

const LAB_A_HEADINGS =
  'result_id,nhs_number,patient_name,date_of_birth,test_code,test_name,result,unit,collected_date';
const LAB_C_HEADINGS = 'Accession No,Patient,DOB,NHS No,Analyte,Value,Units,Collected';

/** Three made-up NHS numbers with valid check digits. */
export const NHS = { alex: '9990000107', sam: '9990000115', kim: '9990000123' };

const LAB_A_ROW = {
  id: 'A-1',
  nhs: NHS.alex,
  name: 'Alex Example',
  dob: '09/04/1980',
  code: 'K',
  test: 'Potassium',
  value: '4.4',
  unit: 'mmol/L',
  collected: '01/12/2026',
};

/** One Lab A line. Pass only the parts that matter to the test. */
export function labARow(changes: Partial<typeof LAB_A_ROW> = {}): string {
  return Object.values({ ...LAB_A_ROW, ...changes }).join(',');
}

/** A Lab A file made of the given lines. */
export function labAFile(...rows: string[]): Buffer {
  return Buffer.from([LAB_A_HEADINGS, ...rows, ''].join('\n'));
}

const LAB_C_ROW = {
  id: 'C1',
  name: '"EXAMPLE, Alex"',
  dob: '04/09/1980',
  nhs: NHS.alex,
  test: 'K+',
  value: '4.4',
  unit: 'mEq/L',
  collected: '12/01/2026',
};

/** One Lab C line. */
export function labCRow(changes: Partial<typeof LAB_C_ROW> = {}): string {
  return Object.values({ ...LAB_C_ROW, ...changes }).join(',');
}

/** A Lab C file, with the byte order mark that the real lab adds. */
export function labCFile(...rows: string[]): Buffer {
  return Buffer.from(`\uFEFF${[LAB_C_HEADINGS, ...rows, ''].join('\r\n')}`);
}

/** One Lab B report with one result. */
export function labBReport(
  observation: Record<string, unknown> = {},
  report: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    reportId: 'R-1',
    patient: {
      nhsNumber: '999 000 0107',
      givenName: 'Alex',
      familyName: 'Example',
      birthDate: '1980-04-09',
    },
    collectedAt: '2026-12-10T08:15:00Z',
    observations: [
      {
        observationId: 'B1',
        test: 'Potassium',
        value: 4.4,
        units: 'mmol/L',
        labFlag: 'N',
        ...observation,
      },
    ],
    ...report,
  };
}

/** A Lab B file made of the given reports. */
export function labBFile(...reports: unknown[]): Buffer {
  return Buffer.from(
    JSON.stringify({ laboratory: 'Lab B', exportedAt: '2026-12-15T06:00:00Z', reports }),
  );
}
