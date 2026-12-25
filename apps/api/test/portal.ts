import { randomUUID } from 'node:crypto';
import type { LoggerService } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { inject } from 'vitest';
import { createApp } from '../src/create-app.js';
import { type ApiSettings, loadApiSettings } from '../src/common/settings.js';
import { APP_ROLE, buildDataSourceOptions, OWNER_ROLE } from '../src/database/data-source.js';
import { TEST_PASSWORDS } from './database-server.js';

/** Address the browser is assumed to use in tests. */
export const WEB_ORIGIN = 'http://localhost:3000';

/** A running API with its own empty database. */
export interface TestPortal {
  app: NestExpressApplication;
  /** Connected as the owner, to check or prepare data behind the API's back. */
  owner: DataSource;
  /** Opens a connection with the same limited rights as the running portal. */
  connectAsPortal: () => Promise<DataSource>;
  close: () => Promise<void>;
}

/** Starts the real API on a new copy of the prepared database. */
export async function startPortal(
  changes: Partial<ApiSettings> = {},
  logger: LoggerService | false = false,
): Promise<TestPortal> {
  const server = inject('database');
  const name = `test_${randomUUID().replaceAll('-', '')}`;
  const connect = async (database: string, username: string): Promise<DataSource> => {
    const password =
      username === OWNER_ROLE ? TEST_PASSWORDS.OWNER_DB_PASSWORD : TEST_PASSWORDS.APP_DB_PASSWORD;
    const source = new DataSource(
      buildDataSourceOptions({
        DB_HOST: server.host,
        DB_PORT: server.port,
        DB_NAME: database,
        username,
        password,
      }),
    );
    return source.initialize();
  };

  const admin = await connect('postgres', OWNER_ROLE);
  // Copying needs the template to itself, so test files take turns.
  await admin.transaction(async (manager) => {
    await manager.query('SELECT pg_advisory_xact_lock(1)');
    const second = await connect('postgres', OWNER_ROLE);
    await second.query(`CREATE DATABASE ${name} TEMPLATE ${server.template}`);
    await second.destroy();
  });
  await admin.destroy();

  const settings = {
    ...loadApiSettings({
      APP_ENV: 'demo',
      DB_HOST: server.host,
      DB_PORT: String(server.port),
      DB_NAME: name,
      WEB_ORIGIN,
      APP_DB_PASSWORD: TEST_PASSWORDS.APP_DB_PASSWORD,
      MFA_ENCRYPTION_KEY: 'test-only-encryption-key-0123456789',
      MFA_REQUIRED: 'false',
    }),
    ...changes,
  };
  const app = await createApp(settings, { logger });
  await app.init();
  const owner = await connect(name, OWNER_ROLE);
  return {
    app,
    owner,
    connectAsPortal: () => connect(name, APP_ROLE),
    close: async () => {
      await app.close();
      await owner.destroy();
    },
  };
}
