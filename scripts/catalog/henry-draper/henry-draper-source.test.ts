import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { lfsContentReadable, REPO_ROOT } from '../../util/paths';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { henryDraperTsv } from './henry-draper-fixture';
import { HENRY_DRAPER, parseHenryDraperTsv } from './henry-draper-source';

const parse = (...rows: string[]) => parseHenryDraperTsv(henryDraperTsv(...rows), HENRY_DRAPER);

describe('parseHenryDraperTsv', () => {
  it('reads a row by its HD, each magnitude with whether it was measured and of how many stars', () => {
    expect(parse('62153\tCP-73  457 A\t114.35\t-74.05\t7.16\t0\t\t6.0\t1\tC\tB9\t7\tR').get(62153)).toEqual({
      hd: 62153, dm: 'CP-73  457 A', raB1900Deg: 114.35, decB1900Deg: -74.05,
      photovisual: { kind: 'magnitude', mag: 7.16, basis: 'measured', combined: false },
      photographic: { kind: 'magnitude', mag: 6, basis: 'inferred', combined: true },
      spectralType: 'B9', remark: 'printed_remark', ref: sourceRowRef(HENRY_DRAPER, 62153),
    });
  });

  it('reads 20, 30, 40 and 50 as the words the catalogue prints, never as magnitudes, and a blank as none', () => {
    const rows = parse(...[20, 30, 40, 50].map((code, i) => `${i + 1}\t\t1\t2\t${code}.0\t0\t\t\t\t\t\t\t`));
    expect([...rows.values()].map((r) => r.photovisual)).toEqual([{ kind: 'nebula' }, { kind: 'variable' }, { kind: 'nova' }, { kind: 'cluster' }]);
    expect(rows.get(1)).toMatchObject({ dm: null, photographic: null, spectralType: null, remark: null });
  });

  it('reads an uncoded 0 as no magnitude, and a coded one as magnitude 0', () => {
    const rows = parse('231301\t\t1\t2\t12.0\t0\t\t0.0\t\t\tK7\t\t', '2\t\t1\t2\t0.0\t0\t\t\t\t\tA0\t\t');
    expect(rows.get(231301)?.photographic).toBeNull();
    expect(rows.get(2)?.photovisual).toMatchObject({ mag: 0, basis: 'measured' });
  });

  it('says a magnitude with no code is unstated, never measured', () => {
    expect(parse('1\t\t1\t2\t7.0\t\t\t\t\t\tA0\t\t').get(1)?.photovisual).toEqual({ kind: 'magnitude', mag: 7, basis: 'unstated', combined: false });
  });

  it('stops on a number printed twice and on a remark the catalogue does not define', () => {
    const row = '1\t\t1\t2\t7.0\t0\t\t7.0\t0\t\tA0\t\t';
    expect(() => parse(row, row)).toThrow(`${HENRY_DRAPER.file}:3: HD 1 has more than one row`);
    expect(() => parse(`${row}X`)).toThrow(/remark/);
  });
});

describe.skipIf(!lfsContentReadable(resolve(REPO_ROOT, HENRY_DRAPER.file)))('the committed catalogue', () => {
  it('holds every number from 1 to 272150 once', () => {
    const hds = [...HENRY_DRAPER.read().keys()];
    expect(hds).toHaveLength(272_150);
    expect([hds[0], hds[hds.length - 1]]).toEqual([1, 272_150]);
  });
});
