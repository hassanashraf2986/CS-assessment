import type { DataSource } from 'typeorm';
import { startPortal, type TestPortal } from './portal.js';

let portal: TestPortal;
let asPortal: DataSource;

beforeAll(async () => {
  portal = await startPortal();
  asPortal = await portal.connectAsPortal();
});
afterAll(async () => {
  await asPortal.destroy();
  await portal.close();
});

describe("the portal's own database user", () => {
  it.each([
    ['change a result value', 'UPDATE lab_results SET value = 1'],
    ['change a flag', "UPDATE lab_results SET flag = 'NORMAL'"],
    ['delete a result', 'DELETE FROM lab_results'],
    ['delete a patient', 'DELETE FROM patients'],
    ['change a name', "UPDATE patients SET family_name = 'x'"],
    ['change a review', 'UPDATE result_reviews SET reviewed_at = now()'],
    ['change an original record', "UPDATE import_rows SET raw_record = 'x'"],
    ['change the audit log', "UPDATE audit_events SET action = 'x'"],
    ['delete the audit log', 'DELETE FROM audit_events'],
    ['give itself another role', "UPDATE users SET role = 'DOCTOR'"],
    ['create a user', "INSERT INTO users (email) VALUES ('x@demo.example')"],
    ['change a reference range', 'UPDATE reference_ranges SET critical_high = 99'],
    ['create a table', 'CREATE TABLE extra (id int)'],
  ])('cannot %s', async (_action, sql) => {
    await expect(asPortal.query(sql)).rejects.toThrow(/permission denied/u);
  });
});

it.each(['audit_events', 'result_reviews', 'import_rows'])(
  'not even the owner can clear %s by mistake',
  async (table) => {
    await expect(portal.owner.query(`DELETE FROM ${table}`)).rejects.toThrow(/permanent/u);
    await expect(portal.owner.query(`TRUNCATE ${table} CASCADE`)).rejects.toThrow(/permanent/u);
  },
);
