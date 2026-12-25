// SIMBAD's WDS component objects, each under the letter the star-to-letter assignment gives its star. See README.md#simbads-letters.

import { componentKey, type ComponentKey } from '../component-tokens-pure';
import type { SimbadWdsXid } from '../load/simbad-pure';
import type { StarAssignment } from './assignment/star-assignment-pure';

/** The source alone moves an object: SIMBAD lists a system's HIP on companions Hipparcos never measured (Ross 458 C). */
function relettered(x: SimbadWdsXid, assignment: Pick<StarAssignment, 'admit'>): SimbadWdsXid {
  const at = (component: string) => assignment.admit(x.wdsId, component, { gaia: x.gaiaSourceId, hip: x.hip });
  const verdict = at(x.component);
  const component = verdict.kind === 'refused' && verdict.id === 'gaia' ? verdict.owner.letter : x.component;
  const settled = at(component);
  const holdsHip = settled.kind === 'own' || settled.kind === 'blend_copy';
  return { ...x, component, hip: holdsHip ? x.hip : null };
}

export interface ReletteredSimbad {
  readonly xids: ReadonlyMap<ComponentKey, SimbadWdsXid>;
  readonly spectra: ReadonlyMap<ComponentKey, string>;
  /** Each object another one keeps its letter from, as SIMBAD printed it. */
  readonly displaced: readonly SimbadWdsXid[];
}

/** Where two objects reach one letter, the one SIMBAD itself gives the letter keeps it. */
export function reletterSimbad(
  xids: ReadonlyMap<ComponentKey, SimbadWdsXid>, spectra: ReadonlyMap<ComponentKey, string>, assignment: Pick<StarAssignment, 'admit'>,
): ReletteredSimbad {
  const objects = [...xids].map(([from, x]) => {
    const own = relettered(x, assignment);
    return { from, printed: x, to: componentKey(own.wdsId, own.component), own };
  });
  const kept = new Map(objects.filter((o) => o.to === o.from).map((o) => [o.to, o]));
  for (const o of objects) if (!kept.has(o.to)) kept.set(o.to, o);
  const inFileOrder = objects.filter((o) => kept.get(o.to) === o);
  return {
    xids: new Map(inFileOrder.map((o) => [o.to, o.own])),
    spectra: new Map(inFileOrder.flatMap((o) => {
      const spect = spectra.get(o.from);
      return spect === undefined ? [] : [[o.to, spect] as const];
    })),
    displaced: objects.filter((o) => kept.get(o.to) !== o).map((o) => o.printed),
  };
}
