import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadApiSettings } from './settings.js';

const SECRET = 'a-made-up-secret-for-this-test-only';
const valid = {
  APP_ENV: 'demo',
  WEB_ORIGIN: 'http://localhost:3000',
  APP_DB_PASSWORD: SECRET,
  MFA_ENCRYPTION_KEY: SECRET,
};

it('requires one-time codes unless they are switched off on purpose', () => {
  expect(loadApiSettings(valid).MFA_REQUIRED).toBe(true);
  expect(loadApiSettings({ ...valid, MFA_REQUIRED: 'false' }).MFA_REQUIRED).toBe(false);
});

it.each([
  ['a missing secret', { APP_DB_PASSWORD: undefined }, 'APP_DB_PASSWORD'],
  ['a short secret', { MFA_ENCRYPTION_KEY: 'short' }, 'MFA_ENCRYPTION_KEY'],
  ['a secret that was never generated', { APP_DB_PASSWORD: 'GENERATE' }, 'APP_DB_PASSWORD'],
  ['production without HTTPS', { APP_ENV: 'production' }, 'WEB_ORIGIN'],
  ['production without codes', { APP_ENV: 'production', MFA_REQUIRED: 'false' }, 'MFA_REQUIRED'],
])('refuses to start with %s', (_label, change, name) => {
  expect(() => loadApiSettings({ ...valid, ...change })).toThrow(name);
});

it('never shows a secret in the error', () => {
  const badSecret = 'too-short-secret';
  expect(() => loadApiSettings({ ...valid, APP_DB_PASSWORD: badSecret })).toThrow(
    expect.objectContaining({ message: expect.not.stringContaining(badSecret) as string }) as Error,
  );
});

it('reads a secret from a file', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'settings-')), 'secret');
  writeFileSync(file, `${SECRET}-from-file\n`);
  const settings = loadApiSettings({
    ...valid,
    APP_DB_PASSWORD: undefined,
    APP_DB_PASSWORD_FILE: file,
  });
  expect(settings.APP_DB_PASSWORD).toBe(`${SECRET}-from-file`);
});
