import type { CurrentUser, MfaSetup } from '@lrp/shared';
import { generate } from 'otplib';
import { type Browser, signInAs } from './browser.js';
import { startPortal, type TestPortal } from './portal.js';

const STEP_SECONDS = 30;

let portal: TestPortal;
let secret: string;

beforeAll(async () => {
  portal = await startPortal({ MFA_REQUIRED: true });
});
afterAll(() => portal.close());

/** Makes the code for now, or for a number of 30-second steps from now. */
const codeFor = (steps = 0, forSecret = secret): Promise<string> =>
  generate({ secret: forSecret, epoch: Math.floor(Date.now() / 1000) + steps * STEP_SECONDS });
const nextStep = async (browser: Browser): Promise<string> => {
  const response = await browser.get('/api/auth/me').expect(200);
  return (response.body as CurrentUser).nextStep;
};
/** Lets the same time step be used again, so that tests need not wait 30 seconds. */
const forgetUsedCodes = () => portal.owner.query('UPDATE users SET mfa_last_used_step = NULL');

it('asks a new user to set up codes, and shows nothing before that', async () => {
  const doctor = await signInAs(portal.app, 'DOCTOR');
  expect(await nextStep(doctor)).toBe('SET_UP_CODE');
  await doctor.get('/api/alerts').expect(403);

  const response = await doctor.post('/api/auth/mfa/setup').expect(200);
  const setup = response.body as MfaSetup;
  secret = setup.secret;
  expect(setup.qrCode).toMatch(/^data:image\/png;base64,/u);
  await doctor.get('/api/alerts').expect(403);

  await doctor
    .post('/api/auth/mfa')
    .send({ code: await codeFor() })
    .expect(204);
  expect(await nextStep(doctor)).toBe('DONE');
  await doctor.get('/api/alerts').expect(200);
});

it('stores the secret encrypted, and will not show or replace it later', async () => {
  const [user] = await portal.owner.query<{ sealed: Buffer }[]>(
    'SELECT mfa_secret_encrypted AS sealed FROM users WHERE mfa_enabled_at IS NOT NULL',
  );
  expect(user?.sealed.toString('latin1')).not.toContain(secret);
  const doctor = await signInAs(portal.app, 'DOCTOR');
  await doctor.post('/api/auth/mfa/setup').expect(409);
});

it('accepts each code once only', async () => {
  await forgetUsedCodes();
  const [first, second] = [
    await signInAs(portal.app, 'DOCTOR'),
    await signInAs(portal.app, 'DOCTOR'),
  ];
  expect(await nextStep(first)).toBe('ENTER_CODE');
  const code = await codeFor();
  await first.post('/api/auth/mfa').send({ code }).expect(204);
  await second.post('/api/auth/mfa').send({ code }).expect(400);
  await second.get('/api/alerts').expect(403);
});

it('refuses a code that is too old', async () => {
  await forgetUsedCodes();
  const doctor = await signInAs(portal.app, 'DOCTOR');
  await doctor
    .post('/api/auth/mfa')
    .send({ code: await codeFor(-3) })
    .expect(400);
});

it('gives a new session token, so one copied before the code step stays useless', async () => {
  await forgetUsedCodes();
  const doctor = await signInAs(portal.app, 'DOCTOR');
  const sessions = () =>
    portal.owner.query<{ open: number }[]>(
      'SELECT count(*)::int AS open FROM sessions WHERE revoked_at IS NULL AND mfa_verified_at IS NULL',
    );
  const [before] = await sessions();
  await doctor
    .post('/api/auth/mfa')
    .send({ code: await codeFor() })
    .expect(204);
  const [after] = await sessions();
  expect(after?.open).toBe((before?.open ?? 0) - 1);
});

it('pauses after five wrong codes, and a correct password does not reset the count', async () => {
  await forgetUsedCodes();
  await portal.owner.query('UPDATE users SET failed_login_count = 0, locked_until = NULL');
  const right = await codeFor();
  const wrong = right === '000000' ? '111111' : '000000';
  const doctor = await signInAs(portal.app, 'DOCTOR');
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await doctor.post('/api/auth/mfa').send({ code: wrong }).expect(400);
  }
  const again = await signInAs(portal.app, 'DOCTOR');
  await again.post('/api/auth/mfa').send({ code: wrong }).expect(400);
  await again
    .post('/api/auth/mfa')
    .send({ code: await codeFor() })
    .expect(400);
  const [user] = await portal.owner.query<{ locked: boolean }[]>(
    'SELECT locked_until > now() AS locked FROM users WHERE mfa_enabled_at IS NOT NULL',
  );
  expect(user?.locked).toBe(true);
});
