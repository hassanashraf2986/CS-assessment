import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

/** Turns the setting, which is text, into a key of the right length for one purpose only. */
const deriveKey = (key: string): Buffer =>
  Buffer.from(hkdfSync('sha256', key, '', 'lab-results-portal/mfa-secret', KEY_BYTES));

/**
 * Encrypts a one-time code secret before it is stored (AES-256-GCM).
 *
 * @param secret - The secret to protect.
 * @param key - The encryption key from the settings.
 * @param ownerId - The user's ID. The result can only be opened with the same ID, so an
 *   encrypted secret copied to another user's row is useless.
 * @returns Random bytes, a tamper check and the encrypted secret.
 */
export function sealSecret(secret: string, key: string, ownerId: string): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, deriveKey(key), iv).setAAD(Buffer.from(ownerId));
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}

/**
 * Decrypts a secret made by {@link sealSecret}.
 *
 * @param sealed - The stored bytes.
 * @param key - The encryption key from the settings.
 * @param ownerId - The user's ID.
 * @returns The original secret.
 * @throws Error if the bytes were changed, or the key or user is wrong.
 */
export function openSecret(sealed: Buffer, key: string, ownerId: string): string {
  const tag = sealed.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv(ALGORITHM, deriveKey(key), sealed.subarray(0, IV_BYTES), {
    authTagLength: TAG_BYTES,
  })
    .setAAD(Buffer.from(ownerId))
    .setAuthTag(tag);
  const encrypted = sealed.subarray(IV_BYTES + TAG_BYTES);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
