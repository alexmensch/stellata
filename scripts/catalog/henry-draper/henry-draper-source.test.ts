import { resolve } from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import { lfsContentReadable, REPO_ROOT } from '../../util/paths';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { henryDraperTsv } from './henry-draper-fixture';
import { HENRY_DRAPER, parseHenryDraperTsv, type HdCatalogueRow } from './henry-draper-source';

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
  let rows: HdCatalogueRow[];
  beforeAll(() => { rows = [...HENRY_DRAPER.read().values()]; });

  const tally = (keys: readonly string[]): Record<string, number> => {
    const counts: Record<string, number> = {};
    for (const key of keys) counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  };
  const kinds = (band: 'photovisual' | 'photographic') => tally(rows.map((r) => {
    const m = r[band];
    return m === null ? 'none' : m.kind === 'magnitude' ? m.basis : m.kind;
  }));
  const combined = (band: 'photovisual' | 'photographic') => rows.filter((r) => r[band]?.kind === 'magnitude' && r[band].combined).length;

  it('holds every number from 1 to 272150 once', () => {
    expect(rows).toHaveLength(272_150);
    expect(rows.every((r, i) => r.hd === i + 1)).toBe(true);
  });

  it('holds the magnitudes, words and blanks /data/henry-draper/README.md counts', () => {
    expect(kinds('photovisual')).toEqual({ measured: 207_860, inferred: 24_257, none: 38_921, nebula: 107, variable: 927, nova: 21, cluster: 57 });
    expect(kinds('photographic')).toEqual({ measured: 149_311, inferred: 111_125, unstated: 1, none: 10_565, nebula: 116, variable: 955, nova: 21, cluster: 56 });
    expect([combined('photovisual'), combined('photographic')]).toEqual([796, 802]);
  });

  it('holds the blanks and remarks that README counts', () => {
    expect(rows.filter((r) => r.dm === null)).toHaveLength(18_881);
    expect(rows.filter((r) => r.spectralType === null)).toHaveLength(4);
    expect(tally(rows.map((r) => String(r.remark)))).toEqual({
      null: 247_405, multiple_images: 15_750, printed_remark: 6_931, plate_edge: 1_801, type_of_cluster_or_nebula: 135, agk1_position: 115, deleted: 13,
    });
  });
});
