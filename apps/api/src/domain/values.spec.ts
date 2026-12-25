import { readValue } from './values.js';

describe('readValue', () => {
  it.each([
    ['4.4', null, '4.4'],
    [' 412 ', null, '412'],
    ['<0.1', '<', '0.1'],
    ['> 300', '>', '300'],
    ['≤5', '<=', '5'],
    ['0', null, '0'],
  ])('reads %j', (text, comparator, number) => {
    const reading = readValue(text, false);
    expect(reading).toMatchObject({ ok: true, comparator });
    expect(reading.ok && reading.number.toFixed()).toBe(number);
  });

  it('reads a thousands comma only for a lab that uses them', () => {
    const reading = readValue('1,250', true);
    expect(reading.ok && reading.number.toFixed()).toBe('1250');
    expect(readValue('1,250', false)).toMatchObject({ ok: false, code: 'VALUE_FORMAT' });
    expect(readValue('1,25', true)).toMatchObject({ ok: false, code: 'VALUE_FORMAT' });
  });

  it.each([
    [null, 'VALUE_MISSING'],
    ['  ', 'VALUE_MISSING'],
    ['HAEMOLYSED', 'SAMPLE_UNUSABLE'],
    ['Hemolyzed', 'SAMPLE_UNUSABLE'],
    ['sample clotted', 'SAMPLE_UNUSABLE'],
    ['PENDING', 'RESULT_PENDING'],
    ['To follow', 'RESULT_PENDING'],
    ['-3.4', 'VALUE_NEGATIVE'],
    ['4,4', 'VALUE_FORMAT'],
    ['1.2E3', 'VALUE_FORMAT'],
    ['1.2.3', 'VALUE_FORMAT'],
    ['4.2-4.8', 'VALUE_NOT_NUMBER'],
    ['6.5 H', 'VALUE_NOT_NUMBER'],
    ['trace', 'VALUE_NOT_NUMBER'],
    ['NaN', 'VALUE_NOT_NUMBER'],
    ['Infinity', 'VALUE_NOT_NUMBER'],
  ])('refuses %j with %s', (text, code) => {
    expect(readValue(text, false)).toMatchObject({ ok: false, code });
  });
});
