// Test-only builders for Stage 6's inputs.

import { wdsPair } from '../../wds/wds-fixture';
import type { WdsPair } from '../../wds/wds-pure';
import type { Stage3Result } from '../astrometry/attach-astrometry';
import { measured } from '../astrometry/astrometry-fixture';
import type { ComponentAstrometry } from '../astrometry/routes-pure';
import type { ComponentKey } from '../component-tokens-pure';
import type { LitIndices } from '../components/component-light';
import type { MassType } from '../components/component-spect-pure';
import type { SimbadWdsXid } from '../load/simbad-pure';
import { judged } from '../optical/evidence-fixture';
import { keeps, type OpticalVia } from '../optical/witnesses-pure';
import { agreeingPosteriors } from '../placement/posterior-fixture';
import { placeSystems, systemStars } from '../placement/place-systems-pure';
import type { OrbitElements } from '../orbits/nss-elements-pure';
import { NO_ORBIT, type PairOrbit } from '../orbits/select-orbit-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import { decomposed, indices, type Side } from '../resolve/resolve-fixture';
import type { PairMassEvidence } from '../masses/mass-ratio-pure';
import { attachStage6, type Stage6Result } from './attach-multiples';

export function elements(over: Partial<OrbitElements> = {}): OrbitElements {
  return {
    pDays: 365.25, tJd: 2451545.0, e: 0.1, a: null, iRad: null, periastronRad: 0.5, nodeRad: null, q: null,
    ...over,
  };
}

/** Two types a component's own unless `over` says otherwise, and no other mass source; an empty type is none. */
export function evidence(primary: string, secondary: string, over: Partial<PairMassEvidence> = {}): PairMassEvidence {
  const own = (spect: string): MassType => ({ spect, via: spect === '' ? 'none' : 'simbad' });
  return {
    primaryType: own(primary), secondaryType: own(secondary), velocities: null, mscMasses: null,
    mags: { magPri: null, magSec: null }, distPc: 10, ...over,
  };
}

export interface PairSpec {
  readonly pair?: Partial<WdsPair>;
  readonly primary?: Side;
  readonly secondary?: Side;
  readonly astrometry?: readonly [ComponentAstrometry, ComponentAstrometry];
  readonly orbit?: PairOrbit;
  readonly optical?: OpticalVia;
}

/** Stage 6 over `specs`, each a kept pair with two Gaia-5p sides unless it says otherwise. */
export function runStage6(
  specs: readonly PairSpec[], ix: LitIndices = indices(), xids: ReadonlyMap<ComponentKey, SimbadWdsXid> = new Map(),
): Stage6Result {
  const pairs: DecomposedPair[] = specs.map((s) =>
    decomposed(wdsPair(s.pair), { primary: s.primary ?? {}, secondary: s.secondary ?? {} }));
  const stage3: Stage3Result = {
    pairs,
    astrometry: new Map(pairs.map((p, i) => {
      const [primary, secondary] = specs[i].astrometry ?? [measured(), measured()];
      return [p, { primary, secondary }];
    })),
    closestCompanion: new Map(), siblingClaimed: [],
    nssOutcomes: [],
  };
  const optical = new Map(pairs.map((p, i) => [p, judged(specs[i].optical ?? 'wds_flag_kept')]));
  const bailerJones = agreeingPosteriors([...stage3.astrometry.values()].flatMap(({ primary, secondary }) => [primary, secondary]));
  return attachStage6(
    stage3,
    { decisions: new Map(pairs.map((p, i) => [p, { orbit: specs[i].orbit ?? NO_ORBIT, candidates: [] }])) },
    { optical },
    placeSystems(systemStars(stage3, ix, bailerJones), (p) => keeps(optical.get(p)!)),
    { indices: ix, simbadWdsXids: xids, bailerJones },
  );
}
