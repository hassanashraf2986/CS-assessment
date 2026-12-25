import { randomUUID } from 'node:crypto';
import type { UserContext } from '../src/common/request-context.js';
import { ImportsService } from '../src/imports/imports.service.js';
import { labAFile, labARow, NHS } from './lab-files.js';
import { startPortal, type TestPortal } from './portal.js';

let portal: TestPortal;
let imports: ImportsService;
let context: UserContext;

beforeAll(async () => {
  portal = await startPortal();
  imports = portal.app.get(ImportsService, { strict: false });
});
afterAll(() => portal.close());

beforeEach(async () => {
  const [user] = await portal.owner.query<{ id: string }[]>(
    "SELECT id FROM users WHERE role = 'LAB_STAFF'",
  );
  context = {
    requestId: randomUUID(),
    ipAddress: '127.0.0.1',
    user: { id: user?.id ?? '', displayName: 'Test Staff', role: 'LAB_STAFF' },
  };
});

const upload = (content: Buffer, name = 'results.csv') =>
  imports.importFile(context, { name, content });
const totals = (summary: Awaited<ReturnType<typeof upload>>) => [
  summary.importedRows,
  summary.heldRows,
  summary.duplicateRows,
];

it('saves results, held records and duplicates, and records it in the audit log', async () => {
  const file = labAFile(
    labARow({ id: 'S-1', value: '6.5' }),
    labARow({ id: 'S-1', value: '6.5' }),
    labARow({ id: 'S-2', value: 'PENDING' }),
  );
  const summary = await upload(file, 'C:\\files\\monday.csv');
  expect(summary).toMatchObject({ fileName: 'monday.csv', status: 'COMPLETED', totalRows: 3 });
  expect(totals(summary)).toEqual([1, 1, 1]);

  const [result] = await portal.owner.query<unknown[]>(
    `SELECT value, flag, flag_direction, collected_on, original_value
       FROM lab_results WHERE source_result_id = 'S-1'`,
  );
  expect(result).toEqual({
    value: '6.5',
    flag: 'CRITICAL',
    flag_direction: 'HIGH',
    collected_on: '2026-12-01',
    original_value: '6.5',
  });
  const [entry] = await portal.owner.query<unknown[]>(
    'SELECT action, details FROM audit_events WHERE $1 = ANY(entity_ids)',
    [summary.id],
  );
  expect(entry).toEqual({ action: 'FILE_IMPORTED', details: { lab: 'LAB_A', records: 3 } });
});

it('treats a second upload of the same file as duplicates only', async () => {
  const file = labAFile(labARow({ id: 'R-1' }), labARow({ id: 'R-2', nhs: '' }));
  expect(totals(await upload(file))).toEqual([1, 1, 0]);
  expect(totals(await upload(file))).toEqual([0, 0, 2]);
});

it('gives the same answer when two people upload the same file at the same moment', async () => {
  const file = labAFile(labARow({ id: 'P-1', nhs: NHS.kim, name: 'Kim Test' }));
  const both = await Promise.all([upload(file), upload(file)]);
  expect(both.map(totals).sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0))).toEqual([
    [0, 0, 1],
    [1, 0, 0],
  ]);
});

it('marks an imported result as disputed when the lab sends a different value', async () => {
  await upload(labAFile(labARow({ id: 'D-1', value: '4.2' })));
  expect(totals(await upload(labAFile(labARow({ id: 'D-1', value: '7.2' }))))).toEqual([0, 1, 0]);
  const [result] = await portal.owner.query<{ value: string; disputed_at: Date | null }[]>(
    "SELECT value, disputed_at FROM lab_results WHERE source_result_id = 'D-1'",
  );
  expect(result?.value).toBe('4.2');
  expect(result?.disputed_at).toBeInstanceOf(Date);
});

it('checks a held record again if the lab resends it after staff have closed it', async () => {
  const conflict = labAFile(
    labARow({ id: 'X-1', value: '4.2' }),
    labARow({ id: 'X-1', value: '7.2' }),
  );
  const confirmed = labAFile(labARow({ id: 'X-1', value: '7.2' }));
  await upload(conflict);
  expect(totals(await upload(confirmed))).toEqual([0, 0, 1]);

  await portal.owner.query(
    `UPDATE held_records SET closed_at = now(), closed_by = $1, close_note = 'Lab will resend'`,
    [context.user.id],
  );
  expect(totals(await upload(confirmed))).toEqual([1, 0, 0]);
});

it('records a rejected file and why', async () => {
  const summary = await upload(Buffer.from('not,a,lab,file\n1,2,3,4\n'), 'holiday.csv');
  expect(summary).toMatchObject({ status: 'REJECTED', totalRows: 0, lab: null });
  expect(summary.rejectMessage).toContain('column headings');
});

it('saves nothing if anything fails halfway', async () => {
  const countAll = () =>
    portal.owner.query(
      `SELECT (SELECT count(*) FROM imports) AS imports, (SELECT count(*) FROM patients) AS patients,
              (SELECT count(*) FROM lab_results) AS results`,
    );
  const before = await countAll();
  await portal.owner.query(`
    CREATE FUNCTION fail() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'simulated failure'; END $$;
    CREATE TRIGGER fail BEFORE INSERT ON held_record_reasons EXECUTE FUNCTION fail()`);
  const file = labAFile(
    labARow({ id: 'F-1', nhs: NHS.sam, name: 'Sam Test' }),
    labARow({ id: 'F-2', value: '' }),
  );
  await expect(upload(file)).rejects.toThrow();
  await portal.owner.query('DROP TRIGGER fail ON held_record_reasons');
  expect(await countAll()).toEqual(before);
});

it('imports a large file in one go', async () => {
  const rows = Array.from({ length: 3000 }, (_, index) => labARow({ id: `L-${index}` }));
  expect(totals(await upload(labAFile(...rows)))).toEqual([3000, 0, 0]);
});
