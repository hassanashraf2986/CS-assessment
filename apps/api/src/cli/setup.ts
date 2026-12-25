import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { loadSetupSettings } from '../common/settings.js';
import { buildDataSourceOptions, OWNER_ROLE } from '../database/data-source.js';
import { prepareDatabase } from './prepare-database.js';

/** Setup command. Runs once before the API starts, and again after every update. */
const settings = loadSetupSettings(process.env);
const database = new DataSource(
  buildDataSourceOptions({
    ...settings,
    username: OWNER_ROLE,
    password: settings.OWNER_DB_PASSWORD,
  }),
);

await database.initialize();
try {
  await prepareDatabase(database, settings);
  console.log('The database is ready.');
} finally {
  await database.destroy();
}
