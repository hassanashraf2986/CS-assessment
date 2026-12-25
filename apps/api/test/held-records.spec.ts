import type {
  Alerts,
  HeldRecordDetail,
  HeldRecordSummary,
  ImportDetail,
  ImportSummary,
  Page,
} from '@lrp/shared';
import { type Browser, signInAs } from './browser.js';
import { labAFile, labARow } from './lab-files.js';
import { startPortal, type TestPortal } from './portal.js';

let portal: TestPortal;
let labStaff: Browser;
let uploaded: ImportSummary;

const list = async (status = 'open'): Promise<Page<HeldRecordSummary>> => {
  const response = await labStaff.get('/api/held-records').query({ status }).expect(200);
  return response.body as Page<HeldRecordSummary>;
};

beforeAll(async () => {
  portal = await startPortal();
  labStaff = await signInAs(portal.app, 'LAB_STAFF');
  const file = labAFile(
    labARow({ id: 'H-1', value: 'PENDING' }),
    labARow({ id: 'H-2', nhs: '', value: '7.2' }),
    labARow({ id: 'H-3', value: '4.2' }),
  );
  const response = await labStaff
    .post('/api/imports')
    .attach('file', file, 'prøver.csv')
    .expect(200);
  uploaded = response.body as ImportSummary;
});
afterAll(() => portal.close());

it('reports the totals and keeps an accented file name', () => {
  expect(uploaded).toMatchObject({
    fileName: 'prøver.csv',
    totalRows: 3,
    importedRows: 1,
    heldRows: 2,
    duplicateRows: 0,
  });
});

it('shows what happened to every line of a file', async () => {
  const response = await labStaff.get(`/api/imports/${uploaded.id}`).expect(200);
  const { rows } = response.body as ImportDetail;
  expect(rows.map((row) => [row.sourceResultId, row.outcome])).toEqual([
    ['H-1', 'HELD'],
    ['H-2', 'HELD'],
    ['H-3', 'IMPORTED'],
  ]);
  expect(rows[0]?.reasons).toHaveLength(1);
});

it('puts records that may be critical first, and gives a reason for each', async () => {
  const { items } = await list();
  expect(items.map((item) => [item.sourceResultId, item.mayBeCritical])).toEqual([
    ['H-2', true],
    ['H-1', false],
  ]);
  for (const item of items) expect(item.reasons[0]?.message.length).toBeGreaterThan(10);
  const { body } = await labStaff.get('/api/alerts').expect(200);
  expect(body as Alerts).toEqual({ heldMayBeCritical: 1, unreviewedCritical: null });
});

it('shows the record exactly as the lab sent it', async () => {
  const { items } = await list();
  const response = await labStaff.get(`/api/held-records/${items[0]?.id}`).expect(200);
  const record = response.body as HeldRecordDetail;
  expect(record.rawRecord).toContain('H-2');
  expect(record.problemFields).toEqual(['nhs_number']);
  expect(Object.keys(record.fields ?? {}).slice(0, 3)).toEqual([
    'result_id',
    'nhs_number',
    'patient_name',
  ]);
  expect(record).toMatchObject({ rowNumber: 2, closedBy: null, closeNote: null });
});

it('needs a note to close a record, and closes it once only', async () => {
  const [record] = (await list()).items;
  const close = (note: string) =>
    labStaff.post(`/api/held-records/${record?.id}/close`).send({ note });
  await close('    ').expect(400);
  await close('Lab A will resend this one').expect(204);
  await close('Lab A will resend this one').expect(409);

  const { items } = await list('closed');
  expect(items.map((item) => item.id)).toEqual([record?.id]);
  const response = await labStaff.get(`/api/held-records/${record?.id}`).expect(200);
  expect(response.body).toMatchObject({
    closedBy: 'Demo Lab Staff',
    closeNote: 'Lab A will resend this one',
  });
});

describe('uploads that cannot be used', () => {
  it('asks for a file', async () => {
    await labStaff.post('/api/imports').expect(400);
  });

  it('records a file that is slightly too large as rejected', async () => {
    const file = Buffer.alloc(5 * 1024 * 1024 + 1, 'a');
    const response = await labStaff
      .post('/api/imports')
      .attach('file', file, 'big.csv')
      .expect(200);
    expect(response.body).toMatchObject({ status: 'REJECTED' });
  });

  it('stops receiving a file that is far too large', async () => {
    const file = Buffer.alloc(8 * 1024 * 1024, 'a');
    await labStaff.post('/api/imports').attach('file', file, 'huge.csv').expect(413);
  });
});
