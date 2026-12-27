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

const countImports = async (): Promise<number> => {
  const [row] = await portal.owner.query<{ count: number }[]>(
    'SELECT count(*)::int AS count FROM imports',
  );
  return row?.count ?? 0;
};

it('refuses records that were uploaded before, even in a renamed file', async () => {
  const file = labAFile(labARow({ id: 'R-1' }), labARow({ id: 'R-2', nhs: '' }));
  const first = await upload(file, 'monday.csv');
  expect(totals(first)).toEqual([1, 1, 0]);
  const before = await countImports();

  await expect(upload(file, 'tuesday.csv')).rejects.toThrow(
    /^tuesday\.csv has the same records as the file uploaded on .+ by .+\. Nothing was added\.$/u,
  );
  expect(await countImports()).toBe(before);
  const attempts = await portal.owner.query<unknown[]>(
    "SELECT entity_ids FROM audit_events WHERE action = 'FILE_REPEATED' AND $1 = ANY(entity_ids)",
    [first.id],
  );
  expect(attempts).toHaveLength(1);
});

it('compares the records and values, not how the file was saved', async () => {
  const rows = [labARow({ id: 'V-1', value: '4.2' }), labARow({ id: 'V-2', value: '4.4' })];
  const file = labAFile(...rows);
  await upload(file);
  const windowsLines = Buffer.from(file.toString().replace(/\r?\n/gu, '\r\n') + '\r\n');
  expect(windowsLines.equals(file)).toBe(false);
  await expect(upload(windowsLines)).rejects.toThrow('has the same records');
  await expect(upload(labAFile(...rows.toReversed()))).rejects.toThrow('has the same records');

  // One changed value makes it a different file, so it is checked and the change is held.
  const changed = labAFile(
    labARow({ id: 'V-1', value: '4.3' }),
    labARow({ id: 'V-2', value: '4.4' }),
  );
  expect(totals(await upload(changed))).toEqual([0, 1, 1]);
});

it('does not bring back closed records when the same file is uploaded again', async () => {
  const file = labAFile(labARow({ id: 'C-1', value: '4.2' }), labARow({ id: 'C-1', value: '7.2' }));
  const { id } = await upload(file);
  await portal.owner.query(
    `UPDATE held_records SET closed_at = now(), closed_by = $1, close_note = 'Lab will resend'
      WHERE import_row_id IN (SELECT id FROM import_rows WHERE import_id = $2)`,
    [context.user.id, id],
  );
  await expect(upload(file)).rejects.toThrow('Nothing was added.');
  const held = await portal.owner.query<unknown[]>(
    `SELECT 1 FROM held_records h JOIN import_rows r ON r.id = h.import_row_id
      WHERE r.source_result_id = 'C-1'`,
  );
  expect(held).toHaveLength(2);
});

it('treats records that arrived in another file as duplicates', async () => {
  const row = labARow({ id: 'W-1' });
  await upload(labAFile(row));
  expect(totals(await upload(labAFile(row, labARow({ id: 'W-2', value: '4.1' }))))).toEqual([
    1, 0, 1,
  ]);
});

it('reads a rejected file again, because nothing was imported from it', async () => {
  const file = Buffer.from('still,not,a,lab,file\n1,2,3,4,5\n');
  await upload(file);
  expect(await upload(file)).toMatchObject({ status: 'REJECTED' });
});

it('imports a file once when two people upload it at the same moment', async () => {
  const file = labAFile(labARow({ id: 'P-1', nhs: NHS.kim, name: 'Kim Test' }));
  const both = await Promise.allSettled([upload(file), upload(file)]);
  expect(both.map((attempt) => attempt.status).sort()).toEqual(['fulfilled', 'rejected']);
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

it('checks a held record again if the lab resends it in a new file after staff have closed it', async () => {
  const conflict = labAFile(
    labARow({ id: 'X-1', value: '4.2' }),
    labARow({ id: 'X-1', value: '7.2' }),
  );
  const confirmed = labARow({ id: 'X-1', value: '7.2' });
  await upload(conflict);
  expect(totals(await upload(labAFile(confirmed, labARow({ id: 'X-2' }))))).toEqual([1, 0, 1]);

  await portal.owner.query(
    `UPDATE held_records SET closed_at = now(), closed_by = $1, close_note = 'Lab will resend'`,
    [context.user.id],
  );
  expect(totals(await upload(labAFile(confirmed)))).toEqual([1, 0, 0]);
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
