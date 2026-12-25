import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Role } from '@lrp/shared';
import request from 'supertest';
import { TEST_PASSWORDS } from './database-server.js';
import { WEB_ORIGIN } from './portal.js';

/** Sign-in details of the two demo users in the test database. */
export const LOGINS: Record<Role, { email: string; password: string }> = {
  DOCTOR: { email: 'doctor@demo.example', password: TEST_PASSWORDS.DEMO_DOCTOR_PASSWORD },
  LAB_STAFF: { email: 'lab@demo.example', password: TEST_PASSWORDS.DEMO_LAB_PASSWORD },
};

/** Behaves like a browser on the portal's own pages: it keeps cookies and sends its origin. */
export function openBrowser(app: NestExpressApplication) {
  return request.agent(app.getHttpServer()).set('Origin', WEB_ORIGIN);
}

/** Opens a browser and signs in. */
export async function signInAs(app: NestExpressApplication, role: Role) {
  const browser = openBrowser(app);
  await browser.post('/api/auth/login').send(LOGINS[role]).expect(204);
  return browser;
}

/** A browser from {@link openBrowser}. */
export type Browser = ReturnType<typeof openBrowser>;
