import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test as base } from '@playwright/test';
import { labAFile, labARow, NHS } from '../apps/api/test/lab-files.js';

const settings = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const readSetting = (name: string): string =>
  new RegExp(`^${name}=(.+)$`, 'm').exec(settings)?.[1] ?? '';

const USERS = {
  doctor: { email: 'doctor@demo.example', password: readSetting('DEMO_DOCTOR_PASSWORD') },
  lab: { email: 'lab@demo.example', password: readSetting('DEMO_LAB_PASSWORD') },
};

/** Fails a test if the page reports any error, such as something blocked by the security policy. */
const test = base.extend({
  page: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      // Refusals are expected in some tests, and Chrome always reports them.
      const isRefusal = message.text().startsWith('Failed to load resource');
      if (message.type() === 'error' && !isRefusal) problems.push(message.text());
    });
    await use(page);
    expect(problems).toEqual([]);
  },
});

async function signIn(page: Page, user: { email: string; password: string }): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}

async function upload(page: Page, name: string, buffer: Buffer): Promise<void> {
  await page.getByLabel('Choose lab files').setInputFiles({ name, mimeType: 'text/csv', buffer });
}

/** Checks a page against WCAG 2.2 AA. */
async function expectAccessible(page: Page): Promise<void> {
  // Half-faded text fails the contrast check. This also waits for loading placeholders to go,
  // which on a slow computer can happen while the test is already waiting.
  await expect
    .poll(() =>
      page.evaluate(() => document.getAnimations().some((item) => item.playState === 'running')),
    )
    .toBe(false);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const found = violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
  expect(found).toEqual([]);
}

test('Lab Staff upload a file, see every outcome, and close a held record', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expectAccessible(page);
  await signIn(page, USERS.lab);
  await expect(page).toHaveURL('/imports');
  await expect(page.getByText('Nothing uploaded yet')).toBeVisible();

  const file = labAFile(
    labARow({ id: 'E-1', value: '6.5', nhs: NHS.sam, name: 'Sam Test' }),
    labARow({ id: 'E-2', value: '5.4', nhs: NHS.kim, name: 'Kim Test' }),
    labARow({ id: 'E-3', value: '4.2' }),
    labARow({ id: 'E-3', value: '4.2' }),
    labARow({ id: 'E-4', value: '7.2', nhs: '' }),
    labARow({ id: 'E-5', value: 'PENDING' }),
  );
  await upload(page, 'monday.csv', file);
  await expect(page.getByText('3 imported, 2 held, 1 already received.')).toBeVisible();
  await expect(page.getByText('1 held record may be critical')).toBeVisible();
  await expectAccessible(page);

  await upload(page, 'monday.csv', file);
  await expect(page.getByText('These lab tests were already uploaded')).toBeVisible();
  await expect(
    page.getByText(
      /^monday\.csv has the same records as the file uploaded on .+ by Demo Lab Staff\./,
    ),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^monday\.csv/ })).toHaveCount(1);
  await expectAccessible(page);
  await upload(page, 'holiday.csv', Buffer.from('some,other,file\n1,2,3\n'));
  await expect(page.getByText('holiday.csv was not accepted')).toBeVisible();

  await page.getByRole('button', { name: /^monday\.csv/ }).click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByRole('row')).toHaveCount(7);
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  await page.getByRole('link', { name: 'Review list', exact: true }).click();
  const rows = page.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('May be critical');
  await expectAccessible(page);
  await rows.first().getByRole('button').click();
  await expect(panel).toContainText('This may be a critical result');
  await expectAccessible(page);
  await panel.getByLabel('What was done?').fill('Lab A will resend it with the NHS number');
  await panel.getByRole('button', { name: 'Close record' }).click();
  await expect(panel).toContainText('Closed by Demo Lab Staff');
  await page.keyboard.press('Escape');
  await expect(rows).toHaveCount(1);
  await expect(page.getByText('may be critical')).toBeHidden();

  // The same file must not bring back the record that was just closed.
  await page.getByRole('link', { name: 'Upload files' }).click();
  await upload(page, 'monday.csv', file);
  await expect(page.getByText('These lab tests were already uploaded')).toBeVisible();
  await page.getByRole('link', { name: 'Review list', exact: true }).click();
  await expect(rows).toHaveCount(1);
});

test('a doctor finds, checks and reviews a critical result', async ({ page }) => {
  await signIn(page, USERS.doctor);
  await expect(page).toHaveURL('/results');
  const rows = page.getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('Critical high');
  await expect(page.getByText('1 critical result to review')).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Critical', exact: true }).click();
  await expect(rows).toHaveCount(1);
  const row = rows.first().getByRole('button');
  await row.focus();
  await page.keyboard.press('Enter');

  const panel = page.getByRole('dialog');
  await expect(panel).toContainText('2.5 mmol/L or below, or 6.5 mmol/L or above');
  await expectAccessible(page);
  await panel.getByRole('button', { name: 'Mark as reviewed' }).click();
  await expect(panel).toContainText('This cannot be undone');
  await panel.getByRole('button', { name: 'Yes, I have reviewed it' }).click();
  await expect(panel).toContainText(/By Dr Demo Doctor, \d{1,2} \w+ \d{4}, \d{2}:\d{2}/);

  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  await expect(rows.first()).toContainText('Reviewed by Dr Demo Doctor');
  await expect(page.getByText('Every critical result has been reviewed')).toBeVisible();
});

test('a failed check for urgent results is shown, not hidden', async ({ page }) => {
  const alerts = '**/api/alerts';
  await page.route(alerts, (route) => route.abort());
  await signIn(page, USERS.doctor);
  await expect(page.getByText('We could not check for urgent results')).toBeVisible();
  await expectAccessible(page);
  await page.unroute(alerts);
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByText('We could not check for urgent results')).toBeHidden();
  await expect(page.getByText('Every critical result has been reviewed')).toBeVisible();
});

test('searching keeps patient details out of the web address', async ({ page }) => {
  await signIn(page, USERS.doctor);
  await page.getByLabel('Patient name or NHS number').fill('test kim');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('1 result for this search')).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByLabel('Patient name or NHS number')).toHaveValue('');
});

test('each role sees only its own pages', async ({ page }) => {
  await signIn(page, USERS.doctor);
  await expect(page.getByRole('link', { name: 'Upload files' })).toHaveCount(0);
  await page.goto('/imports');
  await expect(page.getByText('This page is not part of your role')).toBeVisible();
  await expect(page.getByText('Choose files')).toHaveCount(0);
});

test('nothing is left on the screen after signing out', async ({ page }) => {
  await signIn(page, USERS.doctor);
  await expect(page.getByText('Sam Test')).toBeVisible();
  // Signs out from another page, so that the Back button leads to the one with the patient.
  await page.goto('/held-records');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('You have signed out.')).toBeVisible();
  const backTo = page.waitForRequest((request) => request.isNavigationRequest());
  await page.goBack();
  expect(new URL((await backTo).url()).pathname).toBe('/results');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText('Sam Test')).toHaveCount(0);
});

test('only a session that really ended is reported as ended', async ({ page, context }) => {
  const ENDED = 'Your session has ended';
  // The portal leaves these pages at once, so the test must not wait for them to finish loading.
  const openNew = async (path: string): Promise<Page> => {
    const tab = await context.newPage();
    await tab.goto(path, { waitUntil: 'commit' });
    return tab;
  };

  const firstVisit = await openNew('/');
  await expect(firstVisit.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(firstVisit.getByText(ENDED)).toHaveCount(0);

  await signIn(page, USERS.doctor);
  await context.clearCookies();
  const later = await openNew('/results');
  await expect(later.getByText(ENDED)).toBeVisible();

  await signIn(later, USERS.doctor);
  const otherTab = await openNew('/results');
  await expect(otherTab.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await later.getByRole('button', { name: 'Sign out' }).click();
  await expect(later.getByText('You have signed out.')).toBeVisible();
  await expect(otherTab.getByText('You have signed out.')).toBeVisible({ timeout: 10_000 });

  const nextVisit = await openNew('/');
  await expect(nextVisit.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(nextVisit.getByText(ENDED)).toHaveCount(0);
});

test('an unused session warns first, then ends', async ({ page }) => {
  await page.clock.install();
  await signIn(page, USERS.doctor);
  await expect(page.getByText('Sam Test')).toBeVisible();
  await page.clock.fastForward('13:30');
  await expect(page.getByRole('heading', { name: 'Are you still there?' })).toBeVisible();
  await page.getByRole('button', { name: 'Stay signed in' }).click();
  await expect(page.getByRole('heading', { name: 'Are you still there?' })).toBeHidden();
  await page.clock.fastForward('15:10');
  await expect(page.getByText('signed out because the portal was not used')).toBeVisible();
  // The session must also have ended on the server, not only on this page.
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
});

test('pages work on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, USERS.doctor);
  await expect(page.getByRole('listitem')).toHaveCount(3);
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.getByRole('listitem').first().getByRole('button').click();
  await expect(page.getByRole('dialog')).toContainText('Normal');
  await expect.poll(async () => (await page.getByRole('dialog').boundingBox())?.x).toBe(0);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await expectAccessible(page);
});

test("a doctor sees all of one patient's results on one page", async ({ page }) => {
  const sam = { nhs: NHS.sam, name: 'Sam Test' };
  await signIn(page, USERS.lab);
  await upload(
    page,
    'tuesday.csv',
    labAFile(
      labARow({ ...sam, id: 'E-6', value: '4.4', collected: '05/12/2026' }),
      labARow({ ...sam, id: 'E-7', code: 'NA', test: 'Sodium', value: '119' }),
    ),
  );
  await expect(page.getByText('2 imported, 0 held, 0 already received.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('You have signed out.')).toBeVisible();

  await signIn(page, USERS.doctor);
  await page.getByLabel('Patient name or NHS number').fill('sam');
  await page.keyboard.press('Enter');
  await expect(page.getByText('3 results for this search')).toBeVisible();
  await page.getByRole('listitem').first().getByRole('button').click();
  const panel = page.getByRole('dialog');
  await panel.getByRole('link', { name: 'See all results for this patient' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Sam Test' })).toBeVisible();
  await expect(panel).toBeHidden();
  await expect(page.getByText('3 results, 2 to review')).toBeVisible();
  await expect(page.getByText('Kim Test')).toHaveCount(0);
  const potassium = page.getByRole('region', { name: 'Potassium' }).getByRole('listitem');
  await expect(potassium).toHaveCount(2);
  await expect(potassium.first()).toContainText('5 Dec 2026');
  await expectAccessible(page);
  // Neither the address nor the title may identify the patient, because browsers keep both.
  expect(new URL(page.url()).pathname).toMatch(/^\/patients\/[\da-f-]{36}$/u);
  expect(page.url()).not.toContain(NHS.sam);
  expect(await page.title()).not.toContain('Sam');

  await page.getByRole('region', { name: 'Sodium' }).getByRole('button').click();
  await expect(panel.getByRole('link', { name: 'See all results' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Mark as reviewed' }).click();
  await panel.getByRole('button', { name: 'Yes, I have reviewed it' }).click();
  await expect(panel).toContainText('By Dr Demo Doctor');
  await page.keyboard.press('Escape');
  await expect(page.getByText('3 results, 1 to review')).toBeVisible();

  await page.setViewportSize({ width: 360, height: 740 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.goto('/patients/not-a-patient');
  await expect(page.getByText('Patient not found')).toBeVisible();
});

test('every page has strict security headers', async ({ request }) => {
  const response = await request.get('/sign-in');
  const headers = response.headers();
  expect(headers['content-security-policy']).toMatch(/script-src 'self' 'nonce-[\w+/=]+'/);
  expect(headers['content-security-policy']).not.toContain('unsafe');
  expect(headers['cache-control']).toContain('no-store');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-powered-by']).toBeUndefined();
});

// Last, because it uses up the sign-in limit for this computer.
test('a faked address does not avoid the sign-in limit', async ({ request }) => {
  const attempt = async (number: number): Promise<number> => {
    const response = await request.post('/api/auth/login', {
      headers: { Origin: 'http://localhost:3100', 'X-Forwarded-For': `203.0.113.${number}` },
      data: { email: 'nobody@demo.example', password: 'wrong' },
    });
    return response.status();
  };
  const statuses: number[] = [];
  for (let number = 1; number <= 31; number += 1) statuses.push(await attempt(number));
  expect(statuses.at(-1)).toBe(429);
});
