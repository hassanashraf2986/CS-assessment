import { randomBytes, randomUUID } from 'node:crypto';
import type { Role } from '@lrp/shared';
import type { DataSource, EntityManager } from 'typeorm';
import { hashPassword } from '../auth/passwords.js';

/** What is needed to create a staff account. */
export interface NewUser {
  email: string;
  role: Role;
  displayName: string;
}

/** Audit entries read from the database at a time, so that a long log needs little memory. */
const EXPORT_BATCH = 1000;

/** Random bytes in a new password: 144 bits, far beyond guessing. */
const PASSWORD_BYTES = 18;

/** Records an administration command. There is no portal user, because it runs on the server. */
async function recordCommand(
  manager: EntityManager,
  action: string,
  userId?: string,
): Promise<void> {
  await manager.query(
    `INSERT INTO audit_events (action, outcome, entity_type, entity_ids, request_id, details)
     VALUES ($1, 'SUCCESS', $2, $3, $4, '{"source": "command line"}')`,
    [action, userId ? 'user' : null, userId ? [userId] : [], randomUUID()],
  );
}

/**
 * Creates a staff account with a strong random password.
 *
 * @param database - A connection made as the owner.
 * @param user - Email address, role and name.
 * @returns The password. It is shown once and cannot be read again.
 */
export async function createUser(database: DataSource, user: NewUser): Promise<string> {
  const password = randomBytes(PASSWORD_BYTES).toString('base64url');
  const hash = await hashPassword(password);
  await database.transaction(async (manager) => {
    const [created] = await manager.query<{ id: string }[]>(
      `INSERT INTO users (email, display_name, role, password_hash) VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [user.email.trim().toLowerCase(), user.displayName, user.role, hash],
    );
    await recordCommand(manager, 'USER_CREATED', created?.id);
  });
  return password;
}

/**
 * Removes a user's one-time code set-up, for example after they lose their phone, and signs them
 * out everywhere. Check who they are in person first.
 *
 * @param database - A connection made as the owner.
 * @param email - The user's email address.
 * @throws Error if there is no such user.
 */
export async function resetMfa(database: DataSource, email: string): Promise<void> {
  await database.transaction(async (manager) => {
    const [rows] = await manager.query<[{ id: string }[], number]>(
      `UPDATE users SET mfa_secret_encrypted = NULL, mfa_enabled_at = NULL,
              mfa_last_used_step = NULL
        WHERE email = $1 RETURNING id`,
      [email.trim().toLowerCase()],
    );
    const [user] = rows;
    if (!user) throw new Error('There is no user with this email address.');
    await manager.query(
      'UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
      [user.id],
    );
    await recordCommand(manager, 'MFA_RESET', user.id);
  });
}

/**
 * Reads the whole audit log, oldest first.
 *
 * @param database - A connection made as the owner.
 * @returns One line of JSON per entry, with the name of the member of staff added.
 */
export async function* exportAudit(database: DataSource): AsyncGenerator<string> {
  await recordCommand(database.manager, 'AUDIT_EXPORTED');
  let lastId = '0';
  for (;;) {
    const rows = await database.query<{ id: string }[]>(
      `SELECT a.*, u.display_name AS user_name
         FROM audit_events a LEFT JOIN users u ON u.id = a.user_id
        WHERE a.id > $1 ORDER BY a.id LIMIT ${EXPORT_BATCH}`,
      [lastId],
    );
    for (const row of rows) yield JSON.stringify(row);
    const last = rows.at(-1);
    if (!last) return;
    lastId = last.id;
  }
}
