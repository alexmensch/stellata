import { describe, expect, it } from 'vitest';

import { CellDispositions, parseCellDispositionsTsv } from './cell-dispositions-pure';

const FROM = { file: 'cell-dispositions.tsv', hint: 'h' };
const HEADER = 'tyc\tdivergence\tcell\tfrom\tships\tderived\tbasis\tevidence\n';
const parse = (...rows: string[]) => parseCellDispositionsTsv(HEADER + rows.map((r) => `${r}\n`).join(''), FROM);
const ROW = '1-1-1\tdiffers\thd\ttyc\t10\t11|12\tundecided\tequal V';
const DERIVED = '1-1-1\tderived_only\thd\t\t\t11\tissuer_record\tbrighter';
const LINK = { divergence: 'differs', tyc: '1-1-1', cell: 'hd', from: 'tyc' } as const;
const VALUE = { divergence: 'derived_only', tyc: '1-1-1', cell: 'hd', value: '11' } as const;

describe('parseCellDispositionsTsv', () => {
  it('reads a disposition with the values it was taken over', () => {
    expect(parse(ROW, DERIVED)).toEqual([
      { ...LINK, ships: '10', derived: ['11', '12'], basis: 'undecided', evidence: 'equal V' },
      { ...VALUE, basis: 'issuer_record', evidence: 'brighter' },
    ]);
  });

  it('refuses a second row for a cell, an unknown basis or cell, and one with no evidence', () => {
    expect(() => parse(ROW, ROW)).toThrow(/duplicate 1-1-1 hd from tyc/);
    expect(() => parse(DERIVED, DERIVED)).toThrow(/duplicate 1-1-1 hd 11 derived only/);
    expect(() => parse(ROW.replace('undecided', 'hunch'))).toThrow(/basis/);
    expect(() => parse(ROW.replace('hd', 'gl'))).toThrow(/cell/);
    expect(() => parse(ROW.replace('equal V', ''))).toThrow(/evidence/);
  });

  it('refuses a derived_only row that states a shipped value, a link or several values', () => {
    for (const cells of ['tyc\t\t11', '\t10\t11', '\t\t11|12']) {
      expect(() => parse(`1-1-1\tderived_only\thd\t${cells}\tundecided\te`)).toThrow(/ships nothing/);
    }
  });
});

describe('CellDispositions', () => {
  it('settles two links that contradict one cell with different values', () => {
    const dispositions = new CellDispositions(parse(ROW, '1-1-1\tdiffers\thd\thip\t10\t13\tissuer_record\tposition'));
    expect(dispositions.basisOfLink(LINK, '10', ['11', '12'])).toBe('undecided');
    expect(dispositions.basisOfLink({ ...LINK, from: 'hip' }, '10', ['13'])).toBe('issuer_record');
  });

  it('settles a derived-only value of one record, and no other value', () => {
    const dispositions = new CellDispositions(parse(DERIVED));
    expect(dispositions.basisOf(VALUE)).toBe('issuer_record');
    expect(dispositions.basisOf({ ...VALUE, value: '12' })).toBeNull();
  });

  it('fails on a disposition that settled no queued cell', () => {
    const dispositions = new CellDispositions(parse(ROW, DERIVED));
    expect(() => dispositions.requireAllUsed([LINK, VALUE])).not.toThrow();
    expect(() => dispositions.requireAllUsed([VALUE])).toThrow(/settle no queued cell: 1-1-1 hd from tyc$/);
    expect(() => dispositions.requireAllUsed([LINK])).toThrow(/settle no queued cell: 1-1-1 hd 11 derived only$/);
  });
});
