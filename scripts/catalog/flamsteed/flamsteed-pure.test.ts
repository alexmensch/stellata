import { beforeAll, describe, expect, it } from 'vitest';

import { BSC5 } from '../classic-ids/bsc5-source';
import { CROSS_INDEX } from '../classic-ids/cross-index-source';
import type { CrossIndexRow } from '../classic-ids/classic-ids-parse';
import { WGSN_DESIGNATIONS } from '../naming/wgsn-designations-tsv';
import { CON_INDEX } from '../parse/constellations/constellations';
import type { SimbadIdentsObject } from '../simbad/simbad-idents-parse';
import { SIMBAD_IDENTS } from '../simbad/simbad-idents-source';
import { artifactRows, isReadable } from '../../util/sources/source';
import { catalogueFixture, flamsteedRow } from './flamsteed-fixture';
import { flamsteedIndex, type FlamsteedIndex, type StarKeys } from './flamsteed-pure';
import { flamsteedText, numberedIdent, parseFlamsteed } from './flamsteed-text-pure';
import { flamsteedCatalogue, type FlamsteedCatalogue } from './wagman-pure';
import { WAGMAN_COUNTS, WAGMAN_STARS } from './wagman-source';

const CATALOGUE = catalogueFixture({ Sgr: 30, Lyr: 5, Sco: 9 }, {
  '1 Sgr': { hds: [200] },
  '11 Sgr': { hds: [210] },
  '20 Sgr': { object: 'none' },
  '9 Sco': { hds: [100], secondOf: '5 Sgr' },
  '12 Sgr': { hds: [600] },
});
const WGSN = [
  flamsteedRow(2, 'Sgr', { hd: 220, hip: 22 }), flamsteedRow(70, 'Sgr', { hd: 700, hip: 70 }),
];
const IV27A: CrossIndexRow[] = [
  { hd: 100, hip: 10, bayer: null, flamsteed: 5, cst: 'Sgr' },
  { hd: 200, hip: 20, bayer: null, flamsteed: 11, cst: 'Sgr' },
  { hd: 250, hip: 25, bayer: null, flamsteed: 20, cst: 'Sgr' },
  { hd: 300, hip: 30, bayer: 'alf', flamsteed: 3, cst: 'Lyr' },
  { hd: 400, hip: 40, bayer: null, flamsteed: null, cst: 'Lyr' },
  { hd: 600, hip: null, bayer: null, flamsteed: 12, cst: 'Sgr' },
  { hd: 601, hip: null, bayer: null, flamsteed: 12, cst: 'Sgr' },
];
const object = (oid: number, hips: number[], hds: number[], idents: string[]): SimbadIdentsObject => ({ oid, hips, hds, sourceIds: [], idents });

const index = flamsteedIndex({
  catalogue: CATALOGUE,
  wgsn: WGSN,
  iv27a: IV27A,
  simbad: [
    object(1, [50], [500], ['* 10 Sgr', '* bet Sgr']),
    object(2, [51], [501], ['* 41 Sgr']),
    object(3, [52], [], ['* 4 Ara']),
    object(4, [53], [503], ['* 3 Lyr']),
    object(5, [10], [100], ['* 5 Sgr', '* 7 Sgr', '* 9 Sco']),
    object(6, [54], [], ['* 8 Sgr', '* 9 Sgr']),
  ],
});
const numberIn = (of: FlamsteedIndex['of'], { hd, hds = hd === undefined ? [] : [hd], hip = null }: Partial<StarKeys> & { hd?: number }): [string, string] | null => {
  const sourced = of({ hds, hip });
  return sourced === null ? null : [flamsteedText(sourced.flamsteed), sourced.by];
};
const of = (star: Partial<StarKeys> & { hd?: number }): [string, string] | null => numberIn(index.of, star);

describe('a Flamsteed designation\'s text', () => {
  it('round-trips, and is null for a Bayer letter or another form', () => {
    expect(flamsteedText(parseFlamsteed('39 Psc')!)).toBe('39 Psc');
    expect(numberedIdent('* 39 Psc')).toEqual({ number: 39, conIndex: CON_INDEX.get('psc') });
    expect(numberedIdent('* pi.02 UMi')).toBeNull();
    expect(numberedIdent('V* 39 Psc')).toBeNull();
    expect(parseFlamsteed('39')).toBeNull();
  });

  it('refuses a constellation outside the IAU 88', () => {
    expect(() => parseFlamsteed('3 Zzz')).toThrow(/no IAU-88 constellation/);
  });
});

describe('flamsteedIndex', () => {
  it('takes the paper\'s number, then the IAU list\'s, IV/27A\'s and SIMBAD\'s', () => {
    expect(of({ hd: 200, hip: 20 })).toEqual(['1 Sgr', 'wagman']);
    expect(of({ hd: 220 })).toEqual(['2 Sgr', 'wgsn']);
    expect(of({ hd: 300 })).toEqual(['3 Lyr', 'iv27a']);
    expect(of({ hd: 500 })).toEqual(['10 Sgr', 'simbad']);
  });

  it('gives a star he numbered twice the number it goes by', () => {
    expect(of({ hd: 100, hip: 10 })).toEqual(['5 Sgr', 'wagman']);
  });

  it('reaches a star by its HD or its HIP', () => {
    expect(of({ hip: 50, hd: 999 })).toEqual(['10 Sgr', 'simbad']);
    expect(of({ hip: 30 })).toEqual(['3 Lyr', 'iv27a']);
  });

  it('reaches a star by an alternate HD, and fails where that brings a second number', () => {
    expect(of({ hds: [999, 300] })).toEqual(['3 Lyr', 'iv27a']);
    expect(() => of({ hds: [200, 210] })).toThrow(/several Flamsteed numbers.*1 Sgr, 11 Sgr/);
  });

  it('keeps the number on a companion where its source also puts it on the star a source above does', () => {
    expect(of({ hd: 601 })).toEqual(['12 Sgr', 'iv27a']);
  });

  it('refuses each number once, with what says it is not the star\'s', () => {
    expect(index.refused.map(({ claim, reason, evidence }) => [claim.source, claim.oid, flamsteedText(claim.flamsteed), reason, evidence])).toEqual([
      ['wagman', null, '9 Sco', 'second_number', 'the star goes by 5 Sgr'],
      ['wgsn', null, '70 Sgr', 'past_count', 'Flamsteed numbered 30 stars in Sgr'],
      ['iv27a', null, '11 Sgr', 'another_star', 'Wagman 1987 gives 11 Sgr to HD 210'],
      ['iv27a', null, '20 Sgr', 'no_star', '20 Sgr is no star at the place Flamsteed gave'],
      ['simbad', 2, '41 Sgr', 'past_count', 'Flamsteed numbered 30 stars in Sgr'],
      ['simbad', 3, '4 Ara', 'past_count', 'Flamsteed numbered no stars in Ara'],
      ['simbad', 4, '3 Lyr', 'another_star', 'IV/27A gives 3 Lyr to HD 300'],
      ['simbad', 5, '7 Sgr', 'outranked', 'Wagman 1987 gives the star 5 Sgr'],
    ]);
    expect([of({ hd: 700 }), of({ hd: 250 }), of({ hd: 501 }), of({ hd: 503 })]).toEqual([null, null, null, null]);
  });

  it('fails on a star one source gives two numbers', () => {
    expect(() => of({ hip: 54 })).toThrow(/SIMBAD gives HD none \/ HIP 54 several Flamsteed numbers.*8 Sgr, 9 Sgr/);
  });
});

describe.skipIf(![BSC5, CROSS_INDEX, SIMBAD_IDENTS].every(isReadable))('the rule over the committed tables', () => {
  let catalogue: FlamsteedCatalogue;
  let committed: FlamsteedIndex;
  beforeAll(() => {
    catalogue = flamsteedCatalogue(WAGMAN_STARS.read(), WAGMAN_COUNTS.read(), BSC5.read());
    committed = flamsteedIndex({ catalogue, wgsn: artifactRows(WGSN_DESIGNATIONS), iv27a: CROSS_INDEX.read(), simbad: SIMBAD_IDENTS.read() });
  });

  it('puts every number the paper identifies on its star', () => {
    const missed = catalogue.numbers.filter(({ object }) => object === 'star').flatMap(({ flamsteed, hds, secondOf }) => {
      const text = flamsteedText(secondOf ?? flamsteed);
      return hds.filter((hd) => numberIn(committed.of, { hd })?.[0] !== text).map((hd) => `${text} HD ${hd}`);
    });
    expect(missed).toEqual([]);
  });

  /** A name added here is a new departure from a published list: docs/convention-deviations.md says why each is right. */
  it('overrules the IAU list and IV/27A on these numbers and no others', () => {
    const overruled = committed.refused.filter(({ claim }) => claim.source === 'wgsn' || claim.source === 'iv27a')
      .filter(({ claim, reason }) => claim.source === 'wgsn' || reason !== 'past_count')
      .map(({ claim, reason }) => `${claim.source} ${flamsteedText(claim.flamsteed)} ${reason}`);
    expect(overruled.sort()).toEqual([
      'iv27a 11 Sgr another_star', 'iv27a 18 UMi another_star', 'iv27a 38 Oph another_star', 'iv27a 47 Oph another_star', 'iv27a 74 Cnc no_star',
      'wgsn 212 Pup past_count', 'wgsn 33 Vel past_count', 'wgsn 36 Oph outranked', 'wgsn 47 Tuc past_count', 'wgsn 68 Cas past_count', 'wgsn 70 Sgr past_count',
    ]);
  });
});
