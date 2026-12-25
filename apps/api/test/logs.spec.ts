import { Logger, type LoggerService } from '@nestjs/common';
import { LOGINS, openBrowser, signInAs } from './browser.js';
import { labAFile, labARow, NHS } from './lab-files.js';
import { startPortal } from './portal.js';

it('writes no patient details or passwords to the log, even when the database fails', async () => {
  const lines: string[] = [];
  const keep = (...parts: unknown[]): void => {
    lines.push(JSON.stringify(parts));
  };
  const logger: LoggerService = { log: keep, warn: keep, error: keep, debug: keep };
  const portal = await startPortal({}, logger);
  const labStaff = await signInAs(portal.app, 'LAB_STAFF');
  const doctor = await signInAs(portal.app, 'DOCTOR');
  await openBrowser(portal.app)
    .post('/api/auth/login')
    .send({ ...LOGINS.DOCTOR, password: 'mistyped-password' });

  const upload = (id: string) =>
    labStaff
      .post('/api/imports')
      .attach('file', labAFile(labARow({ id, nhs: NHS.sam, name: 'Sam Test' })), 'results.csv');
  await upload('L-1').expect(200);
  await doctor.post('/api/results/search').send({ patient: 'Sam Test' }).expect(200);
  await doctor.post('/api/results/search').send({ patient: NHS.sam }).expect(200);

  // PostgreSQL repeats the refused values in its error, which is exactly what must not be logged.
  await portal.owner.query(
    `ALTER TABLE lab_results ADD CONSTRAINT refuse CHECK (source_result_id <> 'L-2')`,
  );
  await upload('L-2').expect(500);
  await portal.close();
  Logger.overrideLogger(false);

  const text = lines.join('\n');
  expect(text).toContain('/api/results/search');
  expect(text).toContain('refuse');
  expect(text).not.toMatch(/sam test|mistyped-password|demo\.example/iu);
  expect(text).not.toContain(NHS.sam);
});
