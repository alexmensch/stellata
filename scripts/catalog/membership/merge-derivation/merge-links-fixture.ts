// Two Tycho-2 entries A and B sharing HIP 10, and the link tables the pair and seeding tests weigh them with.

import type { LinkTables } from '../../spine/association-audit-pure';
import type { WitnessVerdict } from '../positional-witness/positional-witness-pure';

export const A = '1-1-1';
export const B = '1-1-2';

export function links(tycSources: Record<string, string>, hipSource: string | null = 'S1'): LinkTables {
  return {
    tycHd: new Map([[B, new Set([100])], ['2-2-2', new Set([300])]]),
    tycHip: new Map([[A, 10], [B, 10], ['2-2-2', 20]]),
    hipHd: new Map([[10, new Set([100])]]),
    hrHd: new Map([[7, 100]]),
    glHip: () => null,
    glHd: () => null,
    sourceOf: {
      tyc: (tyc) => tycSources[tyc] ?? null,
      hip: (hip) => (hip === 10 ? hipSource : null),
      gl: () => null,
    },
    simbad: () => undefined,
  };
}

export const SEPARATIONS = [{ tyc: B, separationArcsec: 0.01 }, { tyc: A, separationArcsec: 2.8 }];
export const ON_B: WitnessVerdict = { kind: 'match', tyc: B, separations: SEPARATIONS };
export const noPosition = (): WitnessVerdict | null => null;
