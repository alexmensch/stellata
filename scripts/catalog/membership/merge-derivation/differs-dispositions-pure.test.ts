import { describe, expect, it } from 'vitest';

import { DiffersDispositions, parseDiffersDispositionsTsv } from './differs-dispositions-pure';

const FROM = { file: 'differs-dispositions.tsv', hint: 'h' };
const HEADER = 'tyc\tcell\tships\tderived\tbasis\tevidence\n';
const parse = (...rows: string[]) => parseDiffersDispositionsTsv(HEADER + rows.map((r) => `${r}\n`).join(''), FROM);
const ROW = '1-1-1\thd\t10\t11|12\tundecided\tequal V';

describe('parseDiffersDispositionsTsv', () => {
  it('reads a disposition with the values it was taken over', () => {
    expect(parse(ROW)).toEqual([
      { tyc: '1-1-1', cell: 'hd', ships: '10', derived: ['11', '12'], basis: 'undecided', evidence: 'equal V' },
    ]);
  });

  it('refuses a second row for a cell, an unknown basis or cell, and one with no evidence', () => {
    expect(() => parse(ROW, ROW)).toThrow(/duplicate 1-1-1 hd/);
    expect(() => parse('1-1-1\thd\t10\t11\thunch\te')).toThrow(/basis/);
    expect(() => parse('1-1-1\tgl\t10\t11\tundecided\te')).toThrow(/cell/);
    expect(() => parse('1-1-1\thd\t10\t11\tundecided\t')).toThrow(/evidence/);
  });
});

describe('DiffersDispositions', () => {
  it('fails on a disposition that settled no queued cell', () => {
    const dispositions = new DiffersDispositions(parse(ROW));
    expect(() => dispositions.requireAllUsed([{ tyc: '1-1-1', cell: 'hd' }])).not.toThrow();
    expect(() => dispositions.requireAllUsed([{ tyc: '1-1-1', cell: 'hr' }])).toThrow(/settle no queued cell: 1-1-1 hd/);
  });
});
