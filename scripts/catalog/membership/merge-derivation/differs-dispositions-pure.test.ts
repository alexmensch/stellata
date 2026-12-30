import { describe, expect, it } from 'vitest';

import { DiffersDispositions, parseDiffersDispositionsTsv } from './differs-dispositions-pure';

const FROM = { file: 'differs-dispositions.tsv', hint: 'h' };
const HEADER = 'tyc\tcell\tfrom\tships\tderived\tbasis\tevidence\n';
const parse = (...rows: string[]) => parseDiffersDispositionsTsv(HEADER + rows.map((r) => `${r}\n`).join(''), FROM);
const ROW = '1-1-1\thd\ttyc\t10\t11|12\tundecided\tequal V';

describe('parseDiffersDispositionsTsv', () => {
  it('reads a disposition with the values it was taken over', () => {
    expect(parse(ROW)).toEqual([
      { tyc: '1-1-1', cell: 'hd', from: 'tyc', ships: '10', derived: ['11', '12'], basis: 'undecided', evidence: 'equal V' },
    ]);
  });

  it('refuses a second row for a cell, an unknown basis or cell, and one with no evidence', () => {
    expect(() => parse(ROW, ROW)).toThrow(/duplicate 1-1-1 hd from tyc/);
    expect(() => parse('1-1-1\thd\ttyc\t10\t11\thunch\te')).toThrow(/basis/);
    expect(() => parse('1-1-1\tgl\ttyc\t10\t11\tundecided\te')).toThrow(/cell/);
    expect(() => parse('1-1-1\thd\ttyc\t10\t11\tundecided\t')).toThrow(/evidence/);
  });
});

describe('DiffersDispositions', () => {
  it('settles two links that contradict one cell with different values', () => {
    const dispositions = new DiffersDispositions(parse(ROW, '1-1-1\thd\thip\t10\t13\tissuer_record\tposition'));
    expect(dispositions.of({ tyc: '1-1-1', cell: 'hd', from: 'tyc' }, '10', ['11', '12'])?.basis).toBe('undecided');
    expect(dispositions.of({ tyc: '1-1-1', cell: 'hd', from: 'hip' }, '10', ['13'])?.basis).toBe('issuer_record');
  });

  it('fails on a disposition that settled no queued cell', () => {
    const dispositions = new DiffersDispositions(parse(ROW));
    expect(() => dispositions.requireAllUsed([{ tyc: '1-1-1', cell: 'hd', from: 'tyc' }])).not.toThrow();
    expect(() => dispositions.requireAllUsed([{ tyc: '1-1-1', cell: 'hd', from: 'hip' }])).toThrow(/settle no queued cell: 1-1-1 hd from tyc/);
  });
});
