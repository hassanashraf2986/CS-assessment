import 'reflect-metadata';
import { loadSetupSettings } from '../common/settings.js';
import { openAsOwner } from './open-as-owner.js';
import { prepareDatabase } from './prepare-database.js';

/** Setup command. Runs once before the API starts, and again after every update. */
const settings = loadSetupSettings(process.env);
await openAsOwner(settings, (database) => prepareDatabase(database, settings));
console.log('The database is ready.');
