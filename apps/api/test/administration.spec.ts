import { createUser, exportAudit, resetMfa } from '../src/cli/administration.js';
import { prepareDatabase } from '../src/cli/prepare-database.js';
import { loadSetupSettings } from '../src/common/settings.js';
import { LOGINS, openBrowser, signInAs } from './browser.js';
import { TEST_PASSWORDS } from './database-server.js';
import { startPortal, type TestPortal } from './portal.js';

let portal: TestPortal;
beforeAll(async () => {
  portal = await startPortal();
});
afterAll(() => portal.close());

it('creates an account that can sign in', async () => {
  const email = 'New.Doctor@demo.example';
  const password = await createUser(portal.owner, {
    email,
    role: 'DOCTOR',
    displayName: 'New Doctor',
  });
  expect(password.length).toBeGreaterThanOrEqual(24);
  await openBrowser(portal.app).post('/api/auth/login').send({ email, password }).expect(204);
});

it('signs a user out everywhere when their one-time codes are reset', async () => {
  const doctor = await signInAs(portal.app, 'DOCTOR');
  await resetMfa(portal.owner, LOGINS.DOCTOR.email);
  await doctor.get('/api/alerts').expect(401);
  await expect(resetMfa(portal.owner, 'nobody@demo.example')).rejects.toThrow('no user');
});

it('exports the whole audit log, including the export itself', async () => {
  const lines: { action: string }[] = [];
  for await (const line of exportAudit(portal.owner)) {
    lines.push(JSON.parse(line) as { action: string });
  }
  const actions = lines.map((line) => line.action);
  expect(actions).toEqual(expect.arrayContaining(['USER_CREATED', 'SIGN_IN', 'MFA_RESET']));
  expect(actions.at(-1)).toBe('AUDIT_EXPORTED');
});

it('blocks the demo users when the same database is prepared for production', async () => {
  const settings = loadSetupSettings({ APP_ENV: 'production', ...TEST_PASSWORDS });
  await prepareDatabase(portal.owner, settings);
  await openBrowser(portal.app).post('/api/auth/login').send(LOGINS.DOCTOR).expect(401);
});
