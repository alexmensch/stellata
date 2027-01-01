import { describe, expect, it } from 'vitest';

import {
  VAR_TYPE_ECLIPSING, VAR_TYPE_ELLIPSOIDAL,
} from '../../../../src/catalog-format/record/catalog-pure';
import type { MscSystemRow } from '../../../binaries/load/msc-pure';
import { ORBIT, pair, type PairOver } from '../../../binaries/pair-fixture';
import type { OrbitVia } from '../../../binaries/multiples-record-pure';
import { columnTable } from '../../../util/tsv/table-pure';
import type { PairEnds } from '../record-index/pair-ends-pure';
import type { ResolvedPair } from '../record-index/pair-resolution-pure';
import { GAIA_NSS } from '../../sources/gaia-nss-source';
import type { DrawnOrbit, EclipseVerdict } from './eclipsing-pair-pure';
import { drawnOrbits, eclipsingCounts, eclipsingPairs, eclipsingStars, listedPairs } from './eclipsing-pairs';

const NSS_HEADER = [
  'source_id', 'nss_solution_type', 'period', 't_periastron', 'eccentricity',
  'a_thiele_innes', 'b_thiele_innes', 'f_thiele_innes', 'g_thiele_innes',
  'inclination', 'arg_periastron', 'mass_ratio', 'semi_amplitude_primary', 'semi_amplitude_secondary', 'significance',
];

function nss(solutions: Readonly<Record<string, string>>) {
  const lines = Object.entries(solutions).map(([source, type]) =>
    [source, type, ...NSS_HEADER.slice(2).map(() => '')].join('\t'));
  return { table: columnTable({ file: 'fixture/nss.tsv', hint: 'h' }, [NSS_HEADER.join('\t'), ...lines, ''].join('\n')), from: GAIA_NSS };
}

function resolved(systemId: string, rendered: PairEnds, over: PairOver = ORBIT): ResolvedPair {
  return { pair: pair(systemId, over), own: rendered, rendered };
}

const row = (systemId: string, orbitVia: OrbitVia) => ({ systemId, orbitRole: 'primary' as const, orbitVia });
const ENDS = { primary: 10, secondary: 11 };

describe('drawnOrbits', () => {
  it('keeps pairs of two records on an orbit', () => {
    const pairs = [
      resolved('00000+0000-AB', ENDS),
      resolved('00000+0000-AC', ENDS, {}),
      resolved('00000+0000-AD', { primary: 10, secondary: null }),
      resolved('00000+0000-AE', { primary: 10, secondary: 10 }),
    ];
    expect(drawnOrbits(pairs, pairs.map((p) => row(p.pair.systemId, 'orb6')), nss({}))).toEqual([
      { systemId: '00000+0000-AB', wdsId: '00000+0000', ends: [10, 11], periodDays: ORBIT.pDays, gaiaEclipsing: false },
    ]);
  });

  it('marks an orbit eclipsing only where the drawn orbit is Gaia\'s eclipsing solution', () => {
    const eclipsing = (orbitVia: OrbitVia, type: string) =>
      drawnOrbits([resolved('00000+0000-AB', ENDS)], [row('00000+0000-AB', orbitVia)], nss({ 1: type }))[0].gaiaEclipsing;
    expect(eclipsing('gaia_nss', 'EclipsingBinary')).toBe(true);
    expect(eclipsing('gaia_nss', 'EclipsingSpectro')).toBe(true);
    expect(eclipsing('gaia_nss', 'SB2')).toBe(false);
    expect(eclipsing('orb6', 'EclipsingBinary')).toBe(false);
  });
});

describe('listedPairs', () => {
  it('reads e and E as eclipsing, not E* (eclipse timing) nor an uncertain code, and skips a pair with no period', () => {
    const msc = (obsType: string, periodDays: number | null = 3) => ({ wdsId: 'W', periodDays, obsType }) as MscSystemRow;
    const flags = listedPairs([msc('S2,E,V'), msc('S1,e'), msc('E?'), msc('E*,S2'), msc('S1'), msc('E', null)]).get('W');
    expect(flags?.map((p) => p.eclipsing)).toEqual([true, true, false, false, false]);
  });
});

describe('eclipsingStars', () => {
  it('takes the eclipsing class with a period and an amplitude, as the card does', () => {
    const star = (varType: number, periodDays: number, amplitudeMag: number) => ({ varType, periodDays, amplitudeMag });
    expect(eclipsingStars([
      star(VAR_TYPE_ECLIPSING, 2.867, 1.27), star(VAR_TYPE_ELLIPSOIDAL, 4, 0.1),
      star(VAR_TYPE_ECLIPSING, 0, 1), star(VAR_TYPE_ECLIPSING, 3, 0),
    ])).toEqual([{ record: 0, periodDays: 2.867 }]);
  });
});

describe('eclipsingPairs', () => {
  it('names each pair once, with every end a verdict was for', () => {
    const o = (systemId: string, ends: [number, number]) => ({ systemId, ends }) as unknown as DrawnOrbit;
    const both = o('AB', [1, 2]);
    const v = (record: number, orbit: DrawnOrbit | null): EclipseVerdict => ({ record, settledBy: 'msc', orbit, byPeriod: orbit });
    expect(eclipsingPairs([v(1, both), v(2, both), v(4, o('CD', [3, 4])), v(5, null)]))
      .toEqual(new Map([['AB', new Set(['primary', 'secondary'])], ['CD', new Set(['secondary'])]]));
  });
});

describe('eclipsingCounts', () => {
  it('counts each verdict once, and a disagreement beside it', () => {
    const o = { systemId: 'AB' } as DrawnOrbit;
    const v = (settledBy: EclipseVerdict['settledBy'], orbit: DrawnOrbit | null, byPeriod = orbit): EclipseVerdict =>
      ({ record: 0, settledBy, orbit, byPeriod });
    expect(eclipsingCounts([
      v('msc', o), v('msc', o, null), v('gaia', o), v('period', o), v('msc', null), v('period', null),
    ])).toEqual({
      eclipsingNamedByMsc: 2, eclipsingNamedByGaia: 1, eclipsingNamedByPeriod: 1, eclipsingFlaggedElsewhere: 1,
      eclipsingUnknown: 1, eclipsingPeriodDisagrees: 1,
    });
  });
});
