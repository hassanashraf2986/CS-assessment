import { fullYearsBetween, isAmbiguousDate, readDate, readTimestamp, toUkDate } from './dates.js';

describe('readDate', () => {
  it('reads the same text differently for a UK lab and a US lab', () => {
    expect(readDate('03/04/2026', 'DMY')).toEqual({ ok: true, date: '2026-04-03' });
    expect(readDate('03/04/2026', 'MDY')).toEqual({ ok: true, date: '2026-03-04' });
  });

  it.each([
    ['31/11/2026', 'DMY', 'IMPOSSIBLE'],
    ['29/02/2026', 'DMY', 'IMPOSSIBLE'],
    ['12/25/2026', 'DMY', 'OTHER_ORDER'],
    ['25/12/2026', 'MDY', 'OTHER_ORDER'],
    ['01/12/26', 'DMY', 'FORMAT'],
    ['46357', 'DMY', 'FORMAT'],
    ['2026-12-01', 'DMY', 'FORMAT'],
    ['', 'DMY', 'MISSING'],
    [null, 'YMD', 'MISSING'],
    ['2026-02-30', 'YMD', 'IMPOSSIBLE'],
  ] as const)('refuses %j read as %s: %s', (text, order, problem) => {
    expect(readDate(text, order)).toEqual({ ok: false, problem });
  });

  it('accepts 29 February in a leap year', () => {
    expect(readDate('29/02/2028', 'DMY')).toEqual({ ok: true, date: '2028-02-29' });
  });
});

describe('isAmbiguousDate', () => {
  it.each([
    ['03/04/2026', true],
    ['04/04/2026', false],
    ['25/12/2026', false],
  ])('%s: %s', (text, expected) => {
    expect(isAmbiguousDate(text)).toBe(expected);
  });
});

describe('readTimestamp', () => {
  it('needs a time zone and a real date', () => {
    expect(readTimestamp('2026-12-10T08:15:00Z')?.toISOString()).toBe('2026-12-10T08:15:00.000Z');
    expect(readTimestamp('2026-12-10T08:15:00')).toBeNull();
    expect(readTimestamp('2026-02-30T08:15:00Z')).toBeNull();
    expect(readTimestamp('2026-12-10T25:15:00Z')).toBeNull();
  });
});

describe('toUkDate', () => {
  it('allows for British Summer Time', () => {
    expect(toUkDate(new Date('2026-07-01T23:30:00Z'))).toBe('2026-07-02');
    expect(toUkDate(new Date('2026-12-01T23:30:00Z'))).toBe('2026-12-01');
  });
});

describe('fullYearsBetween', () => {
  it('counts a birthday only once it has arrived', () => {
    expect(fullYearsBetween('2008-12-02', '2026-12-01')).toBe(17);
    expect(fullYearsBetween('2008-12-01', '2026-12-01')).toBe(18);
  });
});
