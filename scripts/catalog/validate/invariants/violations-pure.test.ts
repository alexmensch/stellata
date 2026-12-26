import { describe, expect, it } from 'vitest';
import { diffViolations, formatViolations, pairKey, parseViolations, violationText, type Violation } from './violations-pure';

const COLUMNS = ['unit', 'miss'];
const row = (key: string, reason: string, values = ['au', '1'], subject = 'AB'): Violation => ({ key, subject, reason, values });

describe('pairKey', () => {
  it('orders the two SIDs by their text, so either order names one pair', () => {
    expect(pairKey(9, 10)).toBe('10,9');
    expect(pairKey(10, 9)).toBe('10,9');
  });
});

describe('formatViolations / parseViolations', () => {
  it('writes rows sorted by key, subject then reason, and reads them back', () => {
    const rows = [row('2,3', 'b'), row('10,1', 'z'), row('2,3', 'a'), row('2,3', 'a', ['au', '1'], 'AA')];
    const text = formatViolations('f.tsv', { columns: COLUMNS, rows });
    expect(text).toBe(
      'key\tsubject\treason\tunit\tmiss\n10,1\tAB\tz\tau\t1\n2,3\tAA\ta\tau\t1\n2,3\tAB\ta\tau\t1\n2,3\tAB\tb\tau\t1\n',
    );
    expect(parseViolations('f.tsv', COLUMNS, text).rows)
      .toEqual([row('10,1', 'z'), row('2,3', 'a', ['au', '1'], 'AA'), row('2,3', 'a'), row('2,3', 'b')]);
  });

  it('refuses two rows with one key, subject and reason', () => {
    expect(() => formatViolations('f.tsv', { columns: COLUMNS, rows: [row('1,2', 'a'), row('1,2', 'a', ['au', '2'])] }))
      .toThrow(/two rows/);
  });

  it('refuses a row whose values do not fill the columns', () => {
    expect(() => formatViolations('f.tsv', { columns: COLUMNS, rows: [row('1,2', 'a', ['au'])] })).toThrow(/1 values for 2/);
  });

  it('refuses a file whose header is not the rule\'s columns', () => {
    expect(() => parseViolations('f.tsv', COLUMNS, 'key\tsubject\treason\tunit\n')).toThrow();
  });
});

describe('violationText', () => {
  it('names the row by key, subject and reason, then its values', () => {
    expect(violationText(row('1,2', 'a', ['au', '1'], 'AC'))).toBe('1,2 AC a au 1');
  });
});

describe('diffViolations', () => {
  it('names each new row and each vanished one, matching on key, subject and reason only', () => {
    const committed = [row('1,2', 'a'), row('1,3', 'a')];
    const computed = [row('1,2', 'a', ['au', '9']), row('1,3', 'a', ['au', '1'], 'AC')];
    expect(diffViolations(computed, committed)).toEqual({
      added: [row('1,3', 'a', ['au', '1'], 'AC')], vanished: [row('1,3', 'a')],
    });
  });
});
