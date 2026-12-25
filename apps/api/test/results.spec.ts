import type {
  Alerts,
  ImportSummary,
  Page,
  PatientResults,
  ResultDetail,
  ResultSummary,
} from '@lrp/shared';
import { type Browser, signInAs } from './browser.js';
import { labAFile, labARow, labCFile, labCRow, NHS } from './lab-files.js';
import { startPortal, type TestPortal } from './portal.js';

let portal: TestPortal;
let doctor: Browser;
let labStaff: Browser;

const upload = async (file: Buffer): Promise<ImportSummary> => {
  const response = await labStaff
    .post('/api/imports')
    .attach('file', file, 'results.csv')
    .expect(200);
  return response.body as ImportSummary;
};
const search = async (filters: object = {}): Promise<Page<ResultSummary>> => {
  const response = await doctor.post('/api/results/search').send(filters).expect(200);
  return response.body as Page<ResultSummary>;
};
const findId = async (sourceId: string): Promise<string> => {
  const [row] = await portal.owner.query<{ id: string }[]>(
    'SELECT id FROM lab_results WHERE source_result_id = $1',
    [sourceId],
  );
  return row?.id ?? '';
};

beforeAll(async () => {
  portal = await startPortal();
  [doctor, labStaff] = await Promise.all([
    signInAs(portal.app, 'DOCTOR'),
    signInAs(portal.app, 'LAB_STAFF'),
  ]);
  await upload(
    labAFile(
      labARow({ id: 'N-1', value: '4.2' }),
      labARow({ id: 'A-1', value: '5.4', nhs: NHS.sam, name: 'Sam Test' }),
      labARow({ id: 'C-1', value: '6.5', nhs: NHS.sam, name: 'Sam Test' }),
      labARow({ id: 'C-2', value: '2.1', nhs: NHS.kim, name: 'Kim Test' }),
    ),
  );
});
afterAll(() => portal.close());

it('shows the most serious results first', async () => {
  const { items, total } = await search();
  expect(total).toBe(4);
  expect(items.map((item) => item.flag)).toEqual(['CRITICAL', 'CRITICAL', 'ABNORMAL', 'NORMAL']);
});

it('filters to critical results only', async () => {
  const { items } = await search({ flag: 'CRITICAL' });
  expect(items.map((item) => item.value).sort((a, b) => a.localeCompare(b))).toEqual([
    '2.1',
    '6.5',
  ]);
});

it.each([
  ['part of a name', 'sam', 2],
  ['names in any order', 'test kim', 1],
  ['an NHS number', NHS.kim, 1],
  ['the start of an NHS number, with a space', `${NHS.kim.slice(0, 3)} ${NHS.kim.slice(3, 9)}`, 1],
  ['a percent sign, which is not a wildcard', '%', 0],
  ['SQL, which is only text', "' OR 1=1 --", 0],
])('searches by %s', async (_label, patient, total) => {
  expect((await search({ patient })).total).toBe(total);
});

it('refuses unknown filters', async () => {
  await doctor.post('/api/results/search').send({ flag: 'URGENT' }).expect(400);
  await doctor.post('/api/results/search').send({ sort: 'name' }).expect(400);
});

it('shows the range, the original values and who has looked', async () => {
  const id = await findId('C-1');
  const response = await doctor.get(`/api/results/${id}`).expect(200);
  expect(response.body).toMatchObject({
    sourceResultId: 'C-1',
    value: '6.5',
    flag: 'CRITICAL',
    direction: 'HIGH',
    original: { value: '6.5' },
    warnings: [],
    review: null,
    history: [{ by: 'Dr Demo Doctor', action: 'Viewed' }],
  });
  expect((response.body as ResultDetail).range.criticalHigh).toBe('6.5');
});

it('records who reviewed a result and when, once only', async () => {
  const id = await findId('C-2');
  const before = Date.now();
  const response = await doctor.post(`/api/results/${id}/review`).expect(200);
  const { review } = response.body as ResultDetail;
  expect(review?.by).toBe('Dr Demo Doctor');
  expect(Math.abs(Date.parse(review?.at ?? '') - before)).toBeLessThan(60_000);

  const again = await doctor.post(`/api/results/${id}/review`).expect(409);
  expect((again.body as { detail: string }).detail).toContain('already reviewed by Dr Demo Doctor');
  expect((await search({ reviewed: true })).items.map((item) => item.id)).toEqual([id]);
  const { body } = await doctor.get('/api/alerts').expect(200);
  expect((body as Alerts).unreviewedCritical).toBe(1);
});

it('accepts only one review when two arrive together', async () => {
  const id = await findId('A-1');
  const review = () => doctor.post(`/api/results/${id}/review`);
  const both = await Promise.all([review(), review()]);
  expect(both.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409]);
});

it('warns the doctor when the lab has since sent something different', async () => {
  await upload(labAFile(labARow({ id: 'N-1', value: '4.9' })));
  const response = await doctor.get(`/api/results/${await findId('N-1')}`).expect(200);
  expect((response.body as ResultDetail).value).toBe('4.2');
  expect((response.body as ResultDetail).warnings[0]).toContain('since sent different details');
});

it('records which results a list showed, but not what was searched for', async () => {
  const { items } = await search({ patient: 'kim' });
  const [entry] = await portal.owner.query<{ entity_ids: string[]; details: object }[]>(
    "SELECT entity_ids, details FROM audit_events WHERE action = 'RESULT_LIST_VIEWED' ORDER BY id DESC LIMIT 1",
  );
  expect(entry?.entity_ids).toEqual(items.map((item) => item.id));
  expect(entry?.details).toEqual({ flag: null, reviewed: null, searchedForPatient: true, page: 1 });
});

it('keeps names and NHS numbers out of the whole audit log', async () => {
  const entries = await portal.owner.query<unknown[]>('SELECT * FROM audit_events');
  const text = JSON.stringify(entries).toLowerCase();
  for (const secret of [NHS.sam, NHS.kim, 'sam test', 'kim test'])
    expect(text).not.toContain(secret);
});

it('answers "not found" for a result that does not exist', async () => {
  const id = '00000000-0000-4000-8000-000000000000';
  await doctor.get(`/api/results/${id}`).expect(404);
  await doctor.post(`/api/results/${id}/review`).expect(404);
  await doctor.get('/api/results/1').expect(400);
});

describe("one patient's results", () => {
  const MAYA = '9990000204';
  let patientId: string;
  const open = async (): Promise<PatientResults> => {
    const response = await doctor.get(`/api/patients/${patientId}/results`).expect(200);
    return response.body as PatientResults;
  };

  beforeAll(async () => {
    const maya = { nhs: MAYA, name: 'Maya Test' };
    const sodium = { code: 'NA', test: 'Sodium', value: '140' };
    await upload(
      labAFile(
        labARow({ ...maya, id: 'M-1', value: '4.1', collected: '01/10/2026' }),
        labARow({ ...maya, ...sodium, id: 'M-2', collected: '05/12/2026' }),
        labARow({ ...maya, id: 'M-3', value: '6.8', collected: '03/12/2026' }),
        labARow({ ...maya, id: 'M-4', value: 'PENDING' }),
      ),
    );
    await upload(
      labCFile(
        labCRow({
          id: 'M-5',
          nhs: MAYA,
          name: '"TEST, Maya"',
          value: '4.9',
          collected: '11/12/2026',
        }),
      ),
    );
    patientId = (await search({ patient: 'maya' })).items[0]?.patient.id ?? '';
  });

  it('shows all of them from every lab, by test and then newest first', async () => {
    const { patient, results, warnings } = await open();
    expect(patient).toEqual({
      id: patientId,
      nhsNumber: MAYA,
      name: 'Maya Test',
      birthDate: '1980-04-09',
    });
    expect(results.map((item) => [item.testName, item.collectedOn, item.value, item.lab])).toEqual([
      ['Potassium', '2026-12-03', '6.8', 'LAB_A'],
      ['Potassium', '2026-11-12', '4.9', 'LAB_C'],
      ['Potassium', '2026-10-01', '4.1', 'LAB_A'],
      ['Sodium', '2026-12-05', '140', 'LAB_A'],
    ]);
    expect(results[0]?.range).toMatchObject({ normalLow: '3.5', normalHigh: '5.3' });
    expect(warnings).toEqual([]);
  });

  it('records which results were shown, without naming the patient', async () => {
    const { results } = await open();
    const [entry] = await portal.owner.query<unknown[]>(
      "SELECT entity_ids, details FROM audit_events WHERE action = 'PATIENT_RESULTS_VIEWED' ORDER BY id DESC LIMIT 1",
    );
    expect(entry).toEqual({ entity_ids: results.map((item) => item.id), details: { patientId } });
  });

  it('warns when another record disagrees about who the patient is', async () => {
    await upload(labAFile(labARow({ id: 'M-6', nhs: MAYA, name: 'Maya Test', dob: '10/04/1980' })));
    const { results, warnings } = await open();
    expect(results).toHaveLength(4);
    expect(warnings[0]).toContain('different name or date of birth');
  });

  it('answers "not found" for a patient who does not exist, and refuses an NHS number', async () => {
    await doctor.get('/api/patients/00000000-0000-4000-8000-000000000000/results').expect(404);
    await doctor.get(`/api/patients/${MAYA}/results`).expect(400);
  });
});
