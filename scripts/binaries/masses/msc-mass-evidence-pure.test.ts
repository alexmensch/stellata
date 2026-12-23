import { describe, expect, it } from 'vitest';

import { mscOrbit, mscSystem } from '../load/load-fixture';
import { buildMscLookup, type MscOrbitRow, type MscSystemRow } from '../load/msc-pure';
import { mscMassEvidence, type DrawnOrbit } from './msc-mass-evidence-pure';

const W = '10000+0000';
const NONE = { velocities: null, mscMasses: null };
const evidence = (orbit: DrawnOrbit, systems: Partial<MscSystemRow>[], orbits: Partial<MscOrbitRow>[] = []) =>
  mscMassEvidence(buildMscLookup(systems.map(mscSystem), orbits.map(mscOrbit), []).massesBySystem.get(W), orbit);
const masses = (priMsun: number, secMsun: number) => ({ priMsun, secMsun });

describe('mscMassEvidence', () => {
  it('takes the row with the drawn period past the one whose label maps to the pair (Castor Ca,Cb = YY Gem)', () => {
    const system = [
      { prim: 'C', sec: 'D', parent: '*' },
      { prim: 'Cab', sec: 'Cc', parent: 'C', periodDays: 54 * 365.25, masses: masses(1.2, 0.05) },
      { prim: 'Ca', sec: 'Cb', parent: 'Cab', periodDays: 0.8143, masses: masses(0.6, 0.6) },
    ];
    expect(evidence({ primary: 'Ca', secondary: 'Cb', pDays: 0.814283 }, system).mscMasses).toEqual(masses(0.6, 0.6));
    expect(evidence({ primary: 'Ca', secondary: 'Cb', pDays: 54 * 365.25 }, system).mscMasses).toEqual(masses(1.2, 0.05));
  });

  it('reads the outer orbit\'s velocities, never the eclipsing pair\'s (Algol Aa,Ab)', () => {
    const orbits = [
      { syst: 'Aa,Ab', per: 2.867, perUnit: 'd', velocities: { k1Kms: 44, k2Kms: 201 } },
      { syst: 'A,B', per: 1.862, perUnit: 'y', velocities: { k1Kms: 12, k2Kms: 31.6 } },
    ];
    const system = [{ prim: 'A', sec: 'B', parent: '*' }, { prim: 'Aa', sec: 'Ab', parent: 'A' }];
    expect(evidence({ primary: 'Aa', secondary: 'Ab', pDays: 680.17 }, system, orbits).velocities).toEqual({ k1Kms: 12, k2Kms: 31.6 });
  });

  it('keeps its own label\'s row through a revised period, but not past the nesting ratio', () => {
    const at = (factor: number) => evidence({ primary: 'A', secondary: 'B', pDays: 1000 }, [{ periodDays: 1000 * factor, masses: masses(2, 1) }]);
    expect([at(4.6).mscMasses, at(1 / 4.6).mscMasses]).toEqual([masses(2, 1), masses(2, 1)]);
    expect([at(4.8), at(1 / 4.8)]).toEqual([NONE, NONE]);
  });

  it('takes no other label\'s row off its branch, or outside the same-orbit ratio', () => {
    const orbit = { primary: 'Aa', secondary: 'Ab', pDays: 100 };
    const row = (prim: string, sec: string, periodDays: number) => [{ prim, sec, parent: '*', periodDays, masses: masses(2, 1) }];
    expect(evidence(orbit, row('Ba', 'Bb', 100))).toEqual(NONE);
    expect(evidence(orbit, row('A', 'B', 111))).toEqual(NONE);
    expect(evidence(orbit, row('A', 'B', 109)).mscMasses).toEqual(masses(2, 1));
  });

  it('turns a row naming the pair the other way round', () => {
    const orbit = { primary: 'A', secondary: 'B', pDays: 100 };
    const reversed = [{ prim: 'B', sec: 'A', periodDays: 100, masses: masses(2, 1) }];
    expect(evidence(orbit, reversed, [{ syst: 'B,A', per: 100, perUnit: 'd', velocities: { k1Kms: 5, k2Kms: 9 } }]))
      .toEqual({ mscMasses: masses(1, 2), velocities: { k1Kms: 9, k2Kms: 5 } });
  });

  it('takes the best edition that states both velocities', () => {
    const edition = (over: Partial<MscOrbitRow>) => ({ syst: 'A,B', per: 100, perUnit: 'd', ...over });
    const later = { k1Kms: 2, k2Kms: 3 };
    const found = evidence({ primary: 'A', secondary: 'B', pDays: 100 }, [{}], [
      edition({ velocities: { k1Kms: 1, k2Kms: 3 } }), edition({ velocities: later }), edition({ nodeDeg: 1, inclDeg: 2 }),
    ]);
    expect(found.velocities).toEqual(later);
  });

  it('is empty without a period on either side, or a system the MSC lists', () => {
    expect(evidence({ primary: 'A', secondary: 'B', pDays: null }, [{ periodDays: 100, masses: masses(2, 1) }])).toEqual(NONE);
    expect(evidence({ primary: 'A', secondary: 'B', pDays: 100 }, [{ masses: masses(2, 1) }])).toEqual(NONE);
    expect(mscMassEvidence(undefined, { primary: 'A', secondary: 'B', pDays: 100 })).toEqual(NONE);
  });
});
