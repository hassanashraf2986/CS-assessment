import { LOGINS, openBrowser, signInAs } from './browser.js';
import { startPortal, type TestPortal } from './portal.js';

let portal: TestPortal;
beforeAll(async () => {
  portal = await startPortal();
});
afterAll(() => portal.close());
beforeEach(() =>
  portal.owner.query(
    'UPDATE users SET failed_login_count = 0, locked_until = NULL, is_active = true',
  ),
);

const tryPassword = (password: string, email = LOGINS.DOCTOR.email) =>
  openBrowser(portal.app).post('/api/auth/login').send({ email, password });

it('signs in and describes the user, without any secret', async () => {
  const browser = await signInAs(portal.app, 'DOCTOR');
  const response = await browser.get('/api/auth/me').expect(200);
  expect(response.body).toEqual({
    id: expect.any(String) as string,
    displayName: 'Dr Demo Doctor',
    role: 'DOCTOR',
    nextStep: 'DONE',
    idleMinutes: 15,
  });
});

it('protects the cookie from scripts and other sites', async () => {
  const response = await tryPassword(LOGINS.DOCTOR.password).expect(204);
  const cookie = String(response.headers['set-cookie']);
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('SameSite=Strict');
});

it('uses a stricter cookie in production', async () => {
  const production = await startPortal({ APP_ENV: 'production' });
  const response = await openBrowser(production.app).post('/api/auth/login').send(LOGINS.DOCTOR);
  await production.close();
  const cookie = String(response.headers['set-cookie']);
  expect(cookie).toMatch(/^__Host-lrp_session=/u);
  expect(cookie).toContain('Secure');
});

it('stores only a hash of the session token', async () => {
  const response = await tryPassword(LOGINS.DOCTOR.password).expect(204);
  const token = /lrp_session=([^;]+)/u.exec(String(response.headers['set-cookie']))?.[1] ?? '';
  expect(token.length).toBeGreaterThanOrEqual(43);
  const rows = await portal.owner.query<unknown[]>(
    'SELECT 1 FROM sessions WHERE token_hash = convert_to($1, $2)',
    [token, 'UTF8'],
  );
  expect(rows).toHaveLength(0);
});

it('answers a wrong password and an unknown user in exactly the same way', async () => {
  const wrong = await tryPassword('not the password').expect(401);
  const unknown = await tryPassword('not the password', 'nobody@demo.example').expect(401);
  expect((unknown.body as { detail: string }).detail).toBe(
    (wrong.body as { detail: string }).detail,
  );
});

it('pauses an account after five wrong passwords, even for the right one', async () => {
  for (let attempt = 0; attempt < 5; attempt += 1)
    await tryPassword('not the password').expect(401);
  await tryPassword(LOGINS.DOCTOR.password).expect(401);
  await portal.owner.query("UPDATE users SET locked_until = now() - interval '1 second'");
  await tryPassword(LOGINS.DOCTOR.password).expect(204);
});

it('refuses a user who has left', async () => {
  const browser = await signInAs(portal.app, 'DOCTOR');
  await portal.owner.query('UPDATE users SET is_active = false');
  await tryPassword(LOGINS.DOCTOR.password).expect(401);
  // Their open session stops working too.
  await browser.get('/api/alerts').expect(401);
});

it('ends the session on the server when signing out', async () => {
  const response = await tryPassword(LOGINS.DOCTOR.password).expect(204);
  const copiedCookie = String(response.headers['set-cookie']).split(';')[0] ?? '';
  const withCopy = () => openBrowser(portal.app).get('/api/auth/me').set('Cookie', copiedCookie);
  await withCopy().expect(200);
  await openBrowser(portal.app).post('/api/auth/logout').set('Cookie', copiedCookie).expect(204);
  await withCopy().expect(401);
});

it.each([
  ['15 idle minutes', "last_seen_at = now() - interval '15 minutes 1 second'"],
  [
    'the maximum length',
    "created_at = now() - interval '9 hours', expires_at = now() - interval '1 second'",
  ],
])('ends the session after %s', async (_limit, change) => {
  const browser = await signInAs(portal.app, 'DOCTOR');
  await portal.owner.query(`UPDATE sessions SET ${change}`);
  await browser.get('/api/alerts').expect(401);
});

it('never records a typed email address or password', async () => {
  await tryPassword('my-secret-typing', 'typed-by-mistake@demo.example').expect(401);
  const entries = await portal.owner.query<unknown[]>('SELECT * FROM audit_events');
  expect(JSON.stringify(entries)).not.toMatch(/typed-by-mistake|my-secret-typing/u);
});

it.each([
  [{ email: 'not-an-email', password: 'x' }],
  [{ email: 'doctor@demo.example' }],
  [{ email: 'doctor@demo.example', password: { $ne: '' } }],
  [{ ...LOGINS.DOCTOR, role: 'LAB_STAFF' }],
])('refuses badly formed sign-in data', async (body) => {
  await openBrowser(portal.app).post('/api/auth/login').send(body).expect(400);
});
