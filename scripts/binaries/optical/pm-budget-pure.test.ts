import { describe, expect, it } from 'vitest';
import { wdsPair } from '../../wds/wds-fixture';
import { measuredA, type OrbitElements } from '../orbits/nss-elements-pure';
import { keplerSemimajorAxisAu, NO_ORBIT, type PairOrbit } from '../orbits/select-orbit-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import { decomposed } from '../resolve/resolve-fixture';
import { CIRCULAR_KM_S_1AU_1MSUN } from './escape-velocity-pure';
import { DEFAULT_TOTAL_MASS } from './evidence-fixture';
import { subPairMotion } from './pm-budget-pure';

describe('subPairMotion', () => {
  const W = '22039-2451';
  const ac = decomposed(wdsPair({ wdsId: W, components: 'AC', rhoLast: 28.0 }));
  const ab = decomposed(wdsPair({ wdsId: W, components: 'AB', rhoLast: 3.4 }));
  const aaAb = decomposed(wdsPair({ wdsId: W, components: 'Aa,Ab', rhoLast: 0.0 }));
  const spectroscopic: OrbitElements = {
    pDays: 6.066, tJd: null, e: null, a: measuredA(0.08), iRad: null, periastronRad: null, nodeRad: null, q: null,
  };
  const orbits = new Map<DecomposedPair, PairOrbit>([[ac, NO_ORBIT], [ab, NO_ORBIT], [aaAb, { orbitVia: 'msc', elements: spectroscopic }]]);
  const masses = new Map([[ac, 1.2], [ab, 1.6], [aaAb, 1.5]]);
  const ANCHOR_PLX = 21.2;

  it('sums the tighter sub-pairs the components host, one Gaia\'s proper motion averages out apart', () => {
    const expected = CIRCULAR_KM_S_1AU_1MSUN * Math.sqrt(1.6 / (3.4 * (1000.0 / ANCHOR_PLX)));
    expect(subPairMotion(ac, [ac, ab, aaAb], (q) => orbits.get(q)!, masses, ANCHOR_PLX).slowKmS).toBeCloseTo(expected, 6);
    expect(subPairMotion(ac, [ac, ab, aaAb], (q) => orbits.get(q)!, masses, ANCHOR_PLX).fastKmS)
      .toBeCloseTo(CIRCULAR_KM_S_1AU_1MSUN * Math.sqrt(1.5 / 0.08), 6);
  });

  it('sizes a fast sub-pair that states no axis by its period', () => {
    const unsized = new Map(orbits).set(aaAb, { orbitVia: 'msc', elements: { ...spectroscopic, a: measuredA(null) } });
    expect(subPairMotion(ac, [ac, aaAb], (q) => unsized.get(q)!, masses, ANCHOR_PLX).fastKmS)
      .toBeCloseTo(CIRCULAR_KM_S_1AU_1MSUN * Math.sqrt(1.5 / keplerSemimajorAxisAu(6.066, 1.5)!), 6);
  });

  it('gives a pair with no measured ρ no budget', () => {
    expect(subPairMotion(aaAb, [ac, ab, aaAb], (q) => orbits.get(q)!, masses, ANCHOR_PLX)).toEqual({ slowKmS: 0.0, fastKmS: 0.0 });
  });

  it('ignores unrelated and wider pairs', () => {
    const acW = decomposed(wdsPair({ wdsId: 'W-1', components: 'AC', rhoLast: 28.0 }));
    const bd = decomposed(wdsPair({ wdsId: 'W-1', components: 'BD', rhoLast: 3.0 }));
    const de = decomposed(wdsPair({ wdsId: 'W-1', components: 'DE', rhoLast: 90.0 }));
    const none = new Map<DecomposedPair, PairOrbit>([acW, bd, de].map((p) => [p, NO_ORBIT]));
    const m = new Map([acW, bd, de].map((p) => [p, DEFAULT_TOTAL_MASS]));
    expect(subPairMotion(acW, [acW, bd, de], (q) => none.get(q)!, m, ANCHOR_PLX)).toEqual({ slowKmS: 0.0, fastKmS: 0.0 });
  });
});
