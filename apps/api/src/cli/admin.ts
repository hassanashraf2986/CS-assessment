import 'reflect-metadata';
import { loadSetupSettings } from '../common/settings.js';
import { createUser, exportAudit, resetMfa } from './administration.js';
import { openAsOwner } from './open-as-owner.js';

const HELP = `Administration commands:
  create-user <email> <DOCTOR|LAB_STAFF> <full name>   Create an account and show its password once
  reset-mfa <email>                                    Let a user set up one-time codes again
  export-audit                                         Print the audit log, one JSON entry per line`;

/** Administration command. Needs the owner's password, so only server administrators can use it. */
const [command, email = '', role = '', ...nameParts] = process.argv.slice(2);
const displayName = nameParts.join(' ').trim();

if (command === 'create-user' && email.includes('@') && displayName) {
  if (role !== 'DOCTOR' && role !== 'LAB_STAFF') throw new Error(HELP);
  await openAsOwner(loadSetupSettings(process.env), async (database) => {
    const password = await createUser(database, { email, role, displayName });
    console.log(`Account created. Password, shown once: ${password}`);
  });
} else if (command === 'reset-mfa' && email) {
  await openAsOwner(loadSetupSettings(process.env), (database) => resetMfa(database, email));
  console.log('Done. The user can set up one-time codes at their next sign-in.');
} else if (command === 'export-audit') {
  await openAsOwner(loadSetupSettings(process.env), async (database) => {
    for await (const line of exportAudit(database)) console.log(line);
  });
} else {
  console.error(HELP);
  process.exitCode = 1;
}
