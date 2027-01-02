import { describe, expect, it } from 'vitest';

import { parseVerdicts, statusOf } from './verdicts-pure';

const FROM = { file: 'fixture/reports.tsv', hint: 'Curate it.' };
const ID = 'iv25/TYC 1-1-1/HD';
const parse = (...rows: string[][]) => parseVerdicts([
  'id\tverified_against\tverified_note\tapproved\tsent\ttext\toutcome\toutcome_note',
  ...rows.map((cells) => Array.from({ length: 8 }, (_, i) => cells[i] ?? '').join('\t')), '',
].join('\n'), FROM);
const VERIFIED = [ID, 'esa1997', 'p. 1'];

describe('parseVerdicts', () => {
  it('reads each stage as its status', () => {
    const status = (...cells: string[]) => statusOf(parse(cells)[0]);
    expect(statusOf(undefined)).toBe('suspected');
    expect(status(...VERIFIED)).toBe('verified');
    expect(status(...VERIFIED, '2027-01-02')).toBe('approved');
    expect(status(...VERIFIED, '2027-01-02', '2027-01-03', 'as sent')).toBe('sent');
    expect(status(...VERIFIED, '2027-01-02', '2027-01-03', 'as sent', 'fixed', 'in the 2028 release')).toBe('fixed');
    expect(status(ID, '', '', '', '', '', 'withdrawn', 'ours')).toBe('withdrawn');
  });

  it("refuses a row marked sent without the owner's approval, or before it", () => {
    expect(() => parse([...VERIFIED, '', '2027-01-03', 'as sent'])).toThrow(/sent without the owner's approval/);
    expect(() => parse([...VERIFIED, '2027-01-04', '2027-01-03', 'as sent'])).toThrow(/sent without the owner's approval/);
  });

  it('refuses a stage missing what it rests on', () => {
    expect(() => parse([ID, 'esa1997'])).toThrow(/verified_against and verified_note are stated together/);
    expect(() => parse([ID, '', '', '2027-01-02'])).toThrow(/approved without a source/);
    expect(() => parse([...VERIFIED, '2027-01-02', '2027-01-03'])).toThrow(/sent and text are stated together/);
    expect(() => parse([ID])).toThrow(/decides nothing/);
    expect(() => parse(VERIFIED, VERIFIED)).toThrow(/decided twice/);
  });
});
