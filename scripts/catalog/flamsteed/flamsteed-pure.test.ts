import { describe, expect, it } from 'vitest';

import { CROSS_INDEX } from '../classic-ids/cross-index-source';
import type { CrossIndexRow } from '../classic-ids/classic-ids-parse';
import { WGSN_DESIGNATIONS } from '../naming/wgsn-designations-tsv';
import { CON_INDEX, CONSTELLATIONS } from '../parse/constellations/constellations';
import { artifactRows } from '../../util/sources/source';
import { flamsteedRow } from './flamsteed-fixture';
import {
  flamsteedIndex, flamsteedRuns, flamsteedText, MAX_RUN_GAP, numberedIdent, parseFlamsteed, printedClaims, type StarKeys,
} from './flamsteed-pure';
import type { SimbadIdentsObject } from '../simbad/simbad-idents-parse';

const IV27A: CrossIndexRow[] = [
  { hd: 100, hip: 10, bayer: null, flamsteed: 5, cst: 'Sgr' },
  { hd: 200, hip: 20, bayer: null, flamsteed: 11, cst: 'Sgr' },
  { hd: 250, hip: 25, bayer: null, flamsteed: 40, cst: 'Sgr' },
  { hd: 300, hip: 30, bayer: 'alf', flamsteed: 3, cst: 'Lyr' },
  { hd: 400, hip: 40, bayer: null, flamsteed: null, cst: 'Lyr' },
];
const WGSN = [flamsteedRow(1, 'Sgr', { hd: 200, hip: 20 }), flamsteedRow(70, 'Sgr', { hd: 700, hip: 70 })];
const object = (oid: number, hips: number[], hds: number[], idents: string[]): SimbadIdentsObject => ({ oid, hips, hds, sourceIds: [], idents });

const index = flamsteedIndex(WGSN, IV27A, [
  object(1, [50], [500], ['* 10 Sgr', '* bet Sgr']),
  object(2, [51], [501], ['* 41 Sgr']),
  object(3, [52], [], ['* 4 Ara']),
  object(4, [53], [503], ['* 5 Sgr']),
  object(5, [10], [100], ['* 5 Sgr', '* 7 Sgr']),
  object(6, [54], [], ['* 8 Sgr', '* 9 Sgr']),
  object(7, [25], [250], ['* 40 Sgr']),
]);
const of = (star: Partial<StarKeys>): [string, string] | null => {
  const sourced = index.of({ hd: null, hip: null, ...star });
  return sourced === null ? null : [flamsteedText(sourced.flamsteed), sourced.by];
};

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
  it('takes the IAU list\'s number over IV/27A\'s, past the run or not', () => {
    expect(of({ hd: 200 })).toEqual(['1 Sgr', 'wgsn']);
    expect(of({ hd: 700 })).toEqual(['70 Sgr', 'wgsn']);
  });

  it('takes IV/27A\'s, then SIMBAD\'s, inside the run', () => {
    expect(of({ hd: 100, hip: 10 })).toEqual(['5 Sgr', 'iv27a']);
    expect(of({ hd: 500 })).toEqual(['10 Sgr', 'simbad']);
  });

  it('matches by HIP only where one side has no HD to compare', () => {
    expect(of({ hip: 50 })).toEqual(['10 Sgr', 'simbad']);
    expect(of({ hip: 50, hd: 999 })).toBeNull();
    expect(of({ hip: 30 })).toEqual(['3 Lyr', 'iv27a']);
  });

  it('refuses past the run, where there is no run, and another star\'s number, and each refused number once', () => {
    expect(index.refused.map(({ claim, reason, evidence }) => [claim.source, claim.oid, flamsteedText(claim.flamsteed), reason, evidence])).toEqual([
      ['iv27a', null, '40 Sgr', 'beyond_run', 'the unbroken run in Sgr ends at 11'],
      ['simbad', 2, '41 Sgr', 'beyond_run', 'the unbroken run in Sgr ends at 11'],
      ['simbad', 3, '4 Ara', 'beyond_run', 'Ara has no unbroken run'],
      ['simbad', 4, '5 Sgr', 'another_star', 'IV/27A gives 5 Sgr to HD 100'],
    ]);
    expect([of({ hd: 250 }), of({ hd: 501 }), of({ hd: 503 })]).toEqual([null, null, null]);
  });

  it('reaches both stars of a pair two sources print one number on, through the HIP they share', () => {
    const pair = flamsteedIndex([flamsteedRow(1, 'Aqr', { hd: 200497, hip: 103981 })], [{ hd: 200496, hip: 103981, bayer: null, flamsteed: 1, cst: 'Aqr' }], []);
    expect(pair.of({ hd: 200496, hip: null })?.by).toBe('iv27a');
    expect(pair.of({ hd: 200497, hip: 103981 })?.by).toBe('wgsn');
    expect(pair.refused).toEqual([]);
  });

  it('fails on a star SIMBAD alone gives two numbers', () => {
    expect(() => of({ hip: 54 })).toThrow(/SIMBAD gives HD null \/ HIP 54 several Flamsteed numbers.*8 Sgr, 9 Sgr/);
  });
});

describe('the two printed sources, over the committed tables', () => {
  it('never put one number on unrelated stars', () => {
    const keysBy = new Map<string, Map<string, Set<string>>>();
    for (const { source, flamsteed, hds, hips } of printedClaims(artifactRows(WGSN_DESIGNATIONS), CROSS_INDEX.read())) {
      const of = keysBy.get(flamsteedText(flamsteed)) ?? new Map<string, Set<string>>();
      const keys = of.get(source) ?? new Set<string>();
      for (const key of [...hds.map((hd) => `hd:${hd}`), ...hips.map((hip) => `hip:${hip}`)]) keys.add(key);
      keysBy.set(flamsteedText(flamsteed), of.set(source, keys));
    }
    const parted = [...keysBy].filter(([, of]) => of.size === 2 && [...of.get('wgsn')!].every((key) => !of.get('iv27a')!.has(key)));
    expect(parted.map(([text]) => text)).toEqual([]);
  });
});

describe('the unbroken run, over the committed tables', () => {
  const claims = printedClaims(artifactRows(WGSN_DESIGNATIONS), CROSS_INDEX.read());

  it('ends at the same number for any gap limit from the one used up to 12', () => {
    const runs = flamsteedRuns(claims);
    for (const gap of [10, 11, 12]) expect(flamsteedRuns(claims, gap)).toEqual(runs);
    expect(MAX_RUN_GAP).toBe(9);
  });

  it('stops before the numbers past it', () => {
    const runs = flamsteedRuns(claims);
    const end = (con: string): number | undefined => runs.get(CONSTELLATIONS.findIndex(({ code }) => code === con));
    expect(Object.fromEntries(['Pup', 'Cen', 'CMa', 'Dra', 'Eri', 'Cas', 'Cru', 'Cha'].map((con) => [con, end(con)])))
      .toEqual({ Pup: 22, Cen: 5, CMa: 31, Dra: 80, Eri: 69, Cas: 55, Cru: 0, Cha: 9 });
  });
});
