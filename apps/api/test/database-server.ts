import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import type { TestProject } from 'vitest/node';
import { prepareDatabase } from '../src/cli/prepare-database.js';
import { loadSetupSettings } from '../src/common/settings.js';
import { buildDataSourceOptions, OWNER_ROLE } from '../src/database/data-source.js';

/** Passwords for a database that exists only while the tests run. */
export const TEST_PASSWORDS = {
  OWNER_DB_PASSWORD: 'test-only-owner-password-0123456789',
  APP_DB_PASSWORD: 'test-only-portal-password-0123456789',
  DEMO_DOCTOR_PASSWORD: 'test-doctor-password',
  DEMO_LAB_PASSWORD: 'test-lab-staff-password',
};

declare module 'vitest' {
  interface ProvidedContext {
    database: { host: string; port: number; template: string };
  }
}

/**
 * Starts a temporary PostgreSQL in Docker and prepares it once with the real setup code.
 * Each test file then gets its own copy, so tests cannot affect each other.
 */
export default async function startDatabase(project: TestProject): Promise<() => Promise<void>> {
  const template = 'lab_results_template';
  const container = await new PostgreSqlContainer('postgres:18-alpine')
    .withUsername(OWNER_ROLE)
    .withPassword(TEST_PASSWORDS.OWNER_DB_PASSWORD)
    .withDatabase(template)
    .withCommand(['postgres', '-c', 'fsync=off'])
    .start();

  const host = container.getHost();
  const port = container.getPort();
  const settings = loadSetupSettings({ APP_ENV: 'demo', ...TEST_PASSWORDS });
  const database = new DataSource(
    buildDataSourceOptions({
      DB_HOST: host,
      DB_PORT: port,
      DB_NAME: template,
      username: OWNER_ROLE,
      password: TEST_PASSWORDS.OWNER_DB_PASSWORD,
    }),
  );
  await database.initialize();
  await prepareDatabase(database, settings);
  // Running setup twice must be harmless, because it runs again after every update.
  await prepareDatabase(database, settings);
  await database.destroy();

  project.provide('database', { host, port, template });
  return async () => {
    await container.stop();
  };
}
