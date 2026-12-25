import { DataSource } from 'typeorm';
import type { SetupSettings } from '../common/settings.js';
import { buildDataSourceOptions, OWNER_ROLE } from '../database/data-source.js';

/**
 * Connects as the owner, runs some work, and always disconnects.
 *
 * @param settings - Checked settings.
 * @param work - What to do with the connection.
 */
export async function openAsOwner(
  settings: SetupSettings,
  work: (database: DataSource) => Promise<void>,
): Promise<void> {
  const database = new DataSource(
    buildDataSourceOptions({
      ...settings,
      username: OWNER_ROLE,
      password: settings.OWNER_DB_PASSWORD,
    }),
  );
  await database.initialize();
  try {
    await work(database);
  } finally {
    await database.destroy();
  }
}
