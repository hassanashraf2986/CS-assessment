/**
 * Creates .env from .env.example with strong random secrets.
 * Never overwrites an existing .env, because that would lock you out of the database.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../.env', import.meta.url);
const template = new URL('../.env.example', import.meta.url);

if (existsSync(target)) {
  console.log('.env already exists, so nothing was changed.');
  process.exit(0);
}

const content = readFileSync(template, 'utf8').replace(
  /^(\w+)=GENERATE$/gm,
  (_line, name) => `${name}=${randomBytes(32).toString('base64url')}`,
);

// 0o600: only the current user can read or write the file.
writeFileSync(target, content, { mode: 0o600, flag: 'wx' });
console.log('.env created with new random secrets. It is ignored by Git.');
