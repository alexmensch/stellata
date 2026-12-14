// Test-only builders for Stage 6's inputs.

import { wdsPair } from '../../wds/wds-fixture';
import type { WdsPair } from '../../wds/wds-pure';
import type { Stage3Result } from '../astrometry/attach-astrometry';
import { measured } from '../astrometry/astrometry-fixture';
import type { ComponentAstrometry } from '../astrometry/routes-pure';
import type { ComponentKey } from '../component-tokens-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { SimbadWdsXid } from '../load/simbad-pure';
import type { OpticalVia } from '../optical/optical-tiers-pure';
import type { OrbitElements } from '../orbits/nss-elements-pure';
import { NO_ORBIT, type PairOrbit } from '../orbits/select-orbit-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import { decomposed, indices, type Side } from '../resolve/resolve-fixture';
import { attachStage6, type Stage6Result } from './attach-multiples';
import type { ComponentSources } from '../components/component-sources';
import { componentSources } from '../components/component-sources-fixture';

export function elements(over: Partial<OrbitElements> = {}): OrbitElements {
  return {
    pDays: 365.25, tJd: 2451545.0, e: 0.1, a: null, iRad: null, periastronRad: 0.5, nodeRad: null, q: null,
    ...over,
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
  specs: readonly PairSpec[], ix: IdentifierIndices = indices(), xids: ReadonlyMap<ComponentKey, SimbadWdsXid> = new Map(),
  sources: ComponentSources = componentSources(),
): Stage6Result {
  const pairs: DecomposedPair[] = specs.map((s) =>
    decomposed(wdsPair(s.pair), { primary: s.primary ?? {}, secondary: s.secondary ?? {} }));
  const stage3: Stage3Result = {
    pairs,
    astrometry: new Map(pairs.map((p, i) => {
      const [primary, secondary] = specs[i].astrometry ?? [measured(), measured()];
      return [p, { primary, secondary }];
    })),
    siblingClaimed: [],
    nssOutcomes: [],
  };
  return attachStage6(
    stage3,
    { decisions: new Map(pairs.map((p, i) => [p, { orbit: specs[i].orbit ?? NO_ORBIT, candidates: [] }])) },
    { optical: new Map(pairs.map((p, i) => [p, specs[i].optical ?? 'wds_notes_kept'])) },
    { indices: ix, simbadWdsXids: xids },
    sources,
  );
}
