import type { DataSource, EntityManager } from 'typeorm';
import { hashPassword } from '../auth/passwords.js';
import { type ClinicalSettings, readClinicalSettings } from '../clinical/clinical-settings.js';
import type { SetupSettings } from '../common/settings.js';
import { APP_ROLE } from '../database/data-source.js';

/** Creates the limited database user, or updates its password. */
async function prepareAppRole(database: DataSource, password: string): Promise<void> {
  const [existing] = await database.query<unknown[]>('SELECT 1 FROM pg_roles WHERE rolname = $1', [
    APP_ROLE,
  ]);
  // PostgreSQL cannot take these as parameters, so its own format() does the quoting.
  const [statement] = await database.query<{ sql: string }[]>(
    `SELECT format('${existing ? 'ALTER' : 'CREATE'} ROLE %I LOGIN PASSWORD %L', $1::text, $2::text)
         AS sql`,
    [APP_ROLE, password],
  );
  await database.query(statement?.sql ?? '');
}

/** Stores the current reference ranges as a new version, unless they are already stored. */
async function storeReferenceRanges(
  manager: EntityManager,
  { config, rangesSha256 }: ClinicalSettings,
): Promise<void> {
  const [created] = await manager.query<{ id: string }[]>(
    `INSERT INTO reference_range_sets (version, file_sha256) VALUES ($1, $2)
     ON CONFLICT (file_sha256) DO NOTHING RETURNING id`,
    [config.rangeVersion, rangesSha256],
  );
  if (!created) return;
  for (const { range } of config.byCode.values()) {
    await manager.query('INSERT INTO reference_ranges VALUES ($1, $2, $3, $4, $5, $6, $7, $8)', [
      created.id,
      range.code,
      range.name,
      range.unit,
      range.normal.low?.toFixed() ?? null,
      range.normal.high?.toFixed() ?? null,
      range.critical.low?.toFixed() ?? null,
      range.critical.high?.toFixed() ?? null,
    ]);
  }
}

/** Ending of every demo email address. It can never receive real email. */
const DEMO_DOMAIN = '@demo.example';

/** Blocks demo users, in case a demo database is later used in production. */
async function blockDemoUsers(manager: EntityManager): Promise<void> {
  await manager.query('UPDATE users SET is_active = false WHERE email LIKE $1', [
    `%${DEMO_DOMAIN}`,
  ]);
}

/** Creates the two demo users listed in the README. */
async function createDemoUsers(manager: EntityManager, settings: SetupSettings): Promise<void> {
  const users = [
    [`doctor${DEMO_DOMAIN}`, 'Dr Demo Doctor', 'DOCTOR', settings.DEMO_DOCTOR_PASSWORD],
    [`lab${DEMO_DOMAIN}`, 'Demo Lab Staff', 'LAB_STAFF', settings.DEMO_LAB_PASSWORD],
  ] as const;
  for (const [email, name, role, password] of users) {
    if (!password) throw new Error('The demo needs DEMO_DOCTOR_PASSWORD and DEMO_LAB_PASSWORD.');
    await manager.query(
      `INSERT INTO users (email, display_name, role, password_hash) VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE
         SET password_hash = EXCLUDED.password_hash, is_active = true`,
      [email, name, role, await hashPassword(password)],
    );
  }
}

/**
 * Prepares the database: limited user, tables, reference ranges and, in demo mode only, the demo
 * users. It is safe to run again, because it changes only what is missing.
 *
 * @param database - A connection made as the owner.
 * @param settings - Checked settings.
 */
export async function prepareDatabase(
  database: DataSource,
  settings: SetupSettings,
): Promise<void> {
  await prepareAppRole(database, settings.APP_DB_PASSWORD);
  await database.runMigrations({ transaction: 'all' });
  await database.transaction(async (manager) => {
    await storeReferenceRanges(manager, readClinicalSettings());
    if (settings.APP_ENV === 'demo') await createDemoUsers(manager, settings);
    else await blockDemoUsers(manager);
  });
}
