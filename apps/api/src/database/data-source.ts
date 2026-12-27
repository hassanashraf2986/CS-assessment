import pg from 'pg';
import type { DataSourceOptions } from 'typeorm';
import { ENTITIES } from './entities.js';
import { InitialSchema1766620800000 } from './migrations/1766620800000-initial-schema.js';
import { DropUnusedIndex1798329600000 } from './migrations/1798329600000-drop-unused-index.js';

/** Database user that owns the tables. Used only by setup and administration commands. */
export const OWNER_ROLE = 'lrp_owner';

/** Limited database user that the running portal uses. */
export const APP_ROLE = 'lrp_app';

const DATE_TYPE = 1082;
// By default dates become a moment in the server's time zone, which can move a date of birth by
// a day. Keeping them as text avoids that.
pg.types.setTypeParser(DATE_TYPE, (value) => value);

/** Where the database is and who is connecting. */
export interface ConnectionDetails {
  DB_HOST: string;
  DB_PORT: number;
  DB_NAME: string;
  username: string;
  password: string;
}

/**
 * Builds the database connection options.
 *
 * Automatic schema changes are off, because every change must be a reviewed migration. Query
 * logging is off, because queries contain patient data.
 *
 * @param details - Where to connect, and as whom.
 * @returns Options for TypeORM.
 */
export function buildDataSourceOptions(details: ConnectionDetails): DataSourceOptions {
  return {
    type: 'postgres',
    host: details.DB_HOST,
    port: details.DB_PORT,
    database: details.DB_NAME,
    username: details.username,
    password: details.password,
    entities: ENTITIES,
    migrations: [InitialSchema1766620800000, DropUnusedIndex1798329600000],
    synchronize: false,
    migrationsRun: false,
    logging: false,
    extra: { max: 10, statement_timeout: 30_000 },
  };
}
