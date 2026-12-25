import { argon2id, hash, verify } from 'argon2';

/** OWASP's minimum for Argon2id: 19 MiB of memory, 2 passes, 1 thread. */
const OPTIONS = { type: argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

/** Shortest password allowed for staff accounts. */
export const MIN_PASSWORD_LENGTH = 15;

/** Longest password accepted. A limit stops very long input from slowing the server. */
export const MAX_PASSWORD_LENGTH = 128;

/**
 * Hashes a password with a random salt.
 *
 * @param password - The password as typed.
 * @returns A hash that is safe to store.
 */
export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

/**
 * Checks a password against a stored hash.
 *
 * @param storedHash - The hash from the database.
 * @param password - The password as typed.
 * @returns True if they match.
 */
export function passwordMatches(storedHash: string, password: string): Promise<boolean> {
  return verify(storedHash, password);
}
