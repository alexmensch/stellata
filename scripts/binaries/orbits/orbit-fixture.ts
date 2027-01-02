// Test-only: a PairOrbit from its route, a Gaia orbit an SB1 unless the test names its solution.

import type { GaiaSolution, OrbitViaOnFile } from '../multiples-record-pure';
import type { OrbitElements } from './nss-elements-pure';
import type { PairOrbit } from './select-orbit-pure';

export function orbitOn(orbitVia: OrbitViaOnFile, elements: OrbitElements, gaiaSolution: GaiaSolution = 'SB1'): PairOrbit {
  return orbitVia === 'gaia_nss' ? { orbitVia, gaiaSolution, elements } : { orbitVia, elements };
}
