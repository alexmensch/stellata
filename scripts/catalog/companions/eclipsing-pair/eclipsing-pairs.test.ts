import { describe, expect, it } from 'vitest';

import {
  VAR_TYPE_ECLIPSING, VAR_TYPE_ELLIPSOIDAL,
} from '../../../../src/catalog-format/record/catalog-pure';
import type { MscSystemRow } from '../../../binaries/load/msc-pure';
import { ORBIT, pair, type PairOver } from '../../../binaries/pair-fixture';
import { GAIA_SOLUTIONS, type GaiaSolution } from '../../../binaries/multiples-record-pure';
import type { PairEnds } from '../record-index/pair-ends-pure';
import type { ResolvedPair } from '../record-index/pair-resolution-pure';
import type { DrawnOrbit, EclipseVerdict } from './eclipsing-pair-pure';
import { drawnOrbits, eclipsingCounts, eclipsingPairs, eclipsingStars, listedPairs } from './eclipsing-pairs';

function resolved(systemId: string, rendered: PairEnds, over: PairOver = ORBIT): ResolvedPair {
  return { pair: pair(systemId, over), own: rendered, rendered, parent: null };
}

const row = (systemId: string, gaiaSolution: GaiaSolution | null = null) => ({ systemId, gaiaSolution });
const ENDS = { primary: 10, secondary: 11 };

describe('drawnOrbits', () => {
  it('keeps pairs of two records on an orbit', () => {
    const pairs = [
      resolved('00000+0000-AB', ENDS),
      resolved('00000+0000-AC', ENDS, {}),
      resolved('00000+0000-AD', { primary: 10, secondary: null }),
      resolved('00000+0000-AE', { primary: 10, secondary: 10 }),
    ];
    expect(drawnOrbits(pairs, pairs.map((p) => row(p.pair.systemId)))).toEqual([
      { systemId: '00000+0000-AB', wdsId: '00000+0000', ends: [10, 11], periodDays: ORBIT.pDays, gaiaEclipsing: false },
    ]);
  });

  it('marks an orbit eclipsing where Gaia fitted it to eclipses', () => {
    const eclipsing = (solution: GaiaSolution | null) =>
      drawnOrbits([resolved('00000+0000-AB', ENDS)], [row('00000+0000-AB', solution)])[0].gaiaEclipsing;
    expect(GAIA_SOLUTIONS.filter(eclipsing)).toEqual(['EclipsingBinary', 'EclipsingSpectro']);
    expect(eclipsing(null)).toBe(false);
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
