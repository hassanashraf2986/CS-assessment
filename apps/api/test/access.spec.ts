import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core';
import { ACCESS_RULE, type AccessRule } from '../src/auth/access.js';
import { type Browser, openBrowser, signInAs } from './browser.js';
import { startPortal, type TestPortal } from './portal.js';

const ID = '00000000-0000-4000-8000-000000000000';

/** Who may use each route. A new route fails this test until it is added here on purpose. */
const EXPECTED: Record<string, string> = {
  'POST auth/login': 'PUBLIC',
  'GET auth/me': 'BEFORE_CODE',
  'POST auth/mfa': 'BEFORE_CODE',
  'POST auth/mfa/setup': 'BEFORE_CODE',
  'POST auth/logout': 'BEFORE_CODE',
  'GET alerts': 'DOCTOR,LAB_STAFF',
  'GET health': 'PUBLIC',
  'POST imports': 'LAB_STAFF',
  'GET imports': 'LAB_STAFF',
  'GET imports/:id': 'LAB_STAFF',
  'GET held-records': 'LAB_STAFF',
  'GET held-records/:id': 'LAB_STAFF',
  'POST held-records/:id/close': 'LAB_STAFF',
  'POST results/search': 'DOCTOR',
  'GET results/:id': 'DOCTOR',
  'POST results/:id/review': 'DOCTOR',
  'GET patients/:id/results': 'DOCTOR',
};

let portal: TestPortal;
let doctor: Browser;
let labStaff: Browser;

beforeAll(async () => {
  portal = await startPortal();
  [doctor, labStaff] = await Promise.all([
    signInAs(portal.app, 'DOCTOR'),
    signInAs(portal.app, 'LAB_STAFF'),
  ]);
});
afterAll(() => portal.close());

/** Reads the real routes and their rules from the running application. */
function listRoutes(): Record<string, string> {
  const modules = [...portal.app.get(ModulesContainer).values()];
  const reflector = portal.app.get(Reflector);
  const scanner = new MetadataScanner();
  const routes: Record<string, string> = {};
  for (const { metatype, instance } of modules.flatMap((module) => [
    ...module.controllers.values(),
  ])) {
    if (!metatype) continue;
    const prefix = Reflect.getMetadata(PATH_METADATA, metatype) as string;
    const controller = instance as Record<string, () => unknown>;
    for (const name of scanner.getAllMethodNames(Object.getPrototypeOf(instance) as object)) {
      const handler = controller[name];
      if (!handler) continue;
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
      if (method === undefined) continue;
      const path = Reflect.getMetadata(PATH_METADATA, handler) as string;
      const rule = reflector.getAllAndOverride<AccessRule | undefined>(ACCESS_RULE, [
        handler,
        metatype,
      ]);
      const parts = [prefix, path].filter((part) => part !== '/').join('/');
      routes[`${RequestMethod[method]} ${parts}`] =
        rule?.kind === 'ROLES' ? rule.roles.join(',') : (rule?.kind ?? 'MISSING');
    }
  }
  return routes;
}

it('gives every route exactly the access that was agreed', () => {
  expect(listRoutes()).toEqual(EXPECTED);
});

const protectedRoutes = Object.entries(EXPECTED)
  .filter(([, rule]) => rule !== 'PUBLIC')
  .map(([route, rule]) => {
    const [method = '', path = ''] = route.split(' ');
    return { method, path: `/api/${path.replace(':id', ID)}`, rule };
  });

const send = (browser: Browser, method: string, path: string) =>
  method === 'GET' ? browser.get(path) : browser.post(path);

it.each(protectedRoutes)('$method $path needs a session', async ({ method, path }) => {
  await send(openBrowser(portal.app), method, path).expect(401);
});

it.each(protectedRoutes.filter(({ rule }) => rule === 'LAB_STAFF'))(
  'a doctor cannot $method $path',
  async ({ method, path }) => {
    await send(doctor, method, path).expect(403);
  },
);

it.each(protectedRoutes.filter(({ rule }) => rule === 'DOCTOR'))(
  'Lab Staff cannot $method $path',
  async ({ method, path }) => {
    await send(labStaff, method, path).expect(403);
  },
);

it('records refused access in the audit log', async () => {
  await doctor.get('/api/imports').expect(403);
  const [entry] = await portal.owner.query<unknown[]>(
    "SELECT outcome, user_role, details FROM audit_events WHERE action = 'ACCESS' ORDER BY id DESC LIMIT 1",
  );
  expect(entry).toEqual({
    outcome: 'DENIED',
    user_role: 'DOCTOR',
    details: { method: 'GET', route: '/api/imports', reason: 'WRONG_ROLE' },
  });
});

describe('changes requested by another website', () => {
  it.each([
    [{ Origin: 'https://attacker.example' }],
    [{ Origin: '' }],
    [{ 'Sec-Fetch-Site': 'cross-site' }],
    [{ 'Sec-Fetch-Site': 'same-site' }],
    [{ 'Sec-Fetch-Site': 'none' }],
  ])('are refused with %j', async (headers) => {
    await doctor.post(`/api/results/${ID}/review`).set(headers).expect(403);
  });
});

it('never lets a browser store a response', async () => {
  const response = await doctor.get('/api/alerts').expect(200);
  expect(response.headers['cache-control']).toBe('no-store');
});

it('hides the details of unexpected errors', async () => {
  await portal.owner.query('ALTER TABLE held_records RENAME TO hidden');
  const response = await doctor.get('/api/alerts');
  await portal.owner.query('ALTER TABLE hidden RENAME TO held_records');
  expect(response.status).toBe(500);
  expect(response.type).toBe('application/problem+json');
  expect(response.text).not.toMatch(/held_records|relation|SELECT/u);
});
