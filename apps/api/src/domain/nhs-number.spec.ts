import { checkNhsNumber } from './nhs-number.js';

describe('checkNhsNumber', () => {
  it.each(['9990000107', '999 000 0107', ' 999-000-0107 '])('accepts %j', (text) => {
    expect(checkNhsNumber(text)).toEqual({ ok: true, nhsNumber: '9990000107' });
  });

  it.each([
    [null, 'NHS_MISSING'],
    ['   ', 'NHS_MISSING'],
    ['999000010', 'NHS_FORMAT'],
    ['99900001O7', 'NHS_FORMAT'],
    ['9.99E+09', 'NHS_FORMAT'],
    ['9990000108', 'NHS_CHECK_DIGIT'],
    ['1111111111', 'NHS_PLACEHOLDER'],
    ['0000000000', 'NHS_PLACEHOLDER'],
  ])('refuses %j with %s', (text, code) => {
    expect(checkNhsNumber(text)).toMatchObject({ ok: false, code });
  });

  it('catches any single mistyped digit', () => {
    const valid = '9990000107';
    for (let position = 0; position < 10; position += 1) {
      for (let digit = 0; digit < 10; digit += 1) {
        const changed = valid.slice(0, position) + String(digit) + valid.slice(position + 1);
        expect(checkNhsNumber(changed).ok).toBe(changed === valid);
      }
    }
  });
});
