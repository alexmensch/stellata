import { describe, expect, it } from 'vitest';

import { HIP_PHOTOMETRY } from '../photometry/hip-photometry-source';
import { CON_INDEX } from '../parse/constellations/constellations';
import { isReadable } from '../../util/sources/source';
import { flamsteedText } from './flamsteed-text-pure';
import { correctWagmanStars, flamsteedCatalogue, parseWagmanCorrections, parseWagmanCounts, parseWagmanStars } from './wagman-pure';
import { WAGMAN_COUNTS, WAGMAN_STARS } from './wagman-source';

const FROM = { file: 'fixture/wagman.tsv', hint: 'h' };
const HEADER = 'con\tnumber\tobject\thr\thd\tv\tsecond_of\tpage\n';
const stars = (...rows: string[]): ReturnType<typeof parseWagmanStars> => parseWagmanStars(HEADER + rows.map((r) => `${r}\n`).join(''), FROM);

describe('the parsers', () => {
  it('refuse a star under both numbers or neither, and a constellation counted twice', () => {
    expect(() => stars('And\t40\tstar\t291\t5\t\t\t212')).toThrow(/never both or neither/);
    expect(() => stars('And\t40\tstar\t\t\t\t\t212')).toThrow(/never both or neither/);
    expect(() => parseWagmanCounts('con\tstars\tbasis\nAnd\t66\tprinted\nAnd\t67\tprinted\n', FROM)).toThrow(/And is counted twice/);
  });

  it('correct an HD cell only while it reads what the correction says was printed', () => {
    const sets = (printed: string): ReturnType<typeof parseWagmanCorrections> => (
      parseWagmanCorrections(`designation\tcolumn\tprinted\tvalue\tfault\tevidence\n9 Lyn\thd\t${printed}\t46318|7\tours\twhy\n`, FROM));
    const rows = stars('Lyn\t9\tstar\t\t43618\t6.5\t\t218');
    expect(correctWagmanStars(rows, sets('43618'), 'c', 't')[0].hds).toEqual([46318, 7]);
    expect(() => correctWagmanStars(rows, sets('1'), 'c', 't')).toThrow(/review it/);
  });

  it('read an HR through V/50, and fail where that entry has no HD', () => {
    const rows = stars('Crt\t17\tstar\t4443|4444\t\t\t\t216', 'And\t33\tnebula\t182\t\t\t\t212');
    const v50 = [{ hr: 4443, hd: 1, name: null }, { hr: 4444, hd: 2, name: null }, { hr: 182, hd: null, name: null }];
    expect(flamsteedCatalogue(rows, new Map(), v50).numbers.map(({ hds }) => hds)).toEqual([[1, 2], []]);
    expect(() => flamsteedCatalogue(rows, new Map(), v50.slice(2))).toThrow(/17 Crt HR 4443, and V\/50 gives that entry no HD/);
  });
});

describe('the committed transcription, against the totals the paper states', () => {
  const rows = WAGMAN_STARS.read();
  const counts = WAGMAN_COUNTS.read();

  it('counts 2,935 stars, 22 duplicates, 83 not to be located and Uranus', () => {
    expect([...counts.values()].reduce((sum, n) => sum + n, 0)).toBe(2935);
    expect(rows.filter(({ secondOf }) => secondOf !== null)).toHaveLength(22);
    expect(rows.filter(({ object }) => object === 'none' || object === 'nova')).toHaveLength(83);
    expect(rows.filter(({ object }) => object === 'planet').map(({ flamsteed }) => flamsteedText(flamsteed))).toEqual(['34 Tau']);
  });

  it('numbers nothing twice, nor past its constellation\'s count', () => {
    expect(new Set(rows.map(({ flamsteed }) => flamsteedText(flamsteed))).size).toBe(rows.length);
    expect(rows.filter(({ flamsteed }) => flamsteed.number > counts.get(flamsteed.conIndex)!)).toEqual([]);
    expect(counts.get(CON_INDEX.get('tuc')!)).toBeUndefined();
  });

  // Why each of the four is still the right star: /data/flamsteed/README.md#provenance.
  it.skipIf(!isReadable(HIP_PHOTOMETRY))('names stars of the magnitude it prints, to 0.6, save four', () => {
    const { hdByHip, vmag } = HIP_PHOTOMETRY.read();
    const hipOf = new Map([...hdByHip].map(([hip, hd]) => [hd, hip]));
    const compared = rows.flatMap(({ flamsteed, hds, v }) => {
      const printed = hds.flatMap((hd) => vmag.get(hipOf.get(hd) ?? -1)?.value ?? []);
      if (v === null || printed.length === 0) return [];
      const combined = -2.5 * Math.log10(printed.reduce((light, m) => light + 10 ** (-0.4 * m), 0));
      return [{ text: flamsteedText(flamsteed), off: Math.abs(combined - v) }];
    });
    expect(compared).toHaveLength(246);
    expect(compared.filter(({ off }) => off > 0.6).map(({ text }) => text)).toEqual(['14 Aqr', '2 Equ', '3 Lib', '81 Vir']);
  });
});
