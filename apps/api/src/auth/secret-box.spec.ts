import { openSecret, sealSecret } from './secret-box.js';

const KEY = 'a-test-key-that-is-long-enough-0123';

it('opens what it sealed, and never produces the same bytes twice', () => {
  const sealed = sealSecret('JBSWY3DP', KEY, 'user-1');
  expect(openSecret(sealed, KEY, 'user-1')).toBe('JBSWY3DP');
  expect(sealed.toString('utf8')).not.toContain('JBSWY3DP');
  expect(sealSecret('JBSWY3DP', KEY, 'user-1')).not.toEqual(sealed);
});

it('refuses a wrong key, another user, or changed bytes', () => {
  const sealed = sealSecret('JBSWY3DP', KEY, 'user-1');
  const changed = Buffer.from(sealed);
  changed[changed.length - 1] = (changed.at(-1) ?? 0) ^ 1;
  expect(() => openSecret(sealed, `${KEY}x`, 'user-1')).toThrow();
  expect(() => openSecret(sealed, KEY, 'user-2')).toThrow();
  expect(() => openSecret(changed, KEY, 'user-1')).toThrow();
});
