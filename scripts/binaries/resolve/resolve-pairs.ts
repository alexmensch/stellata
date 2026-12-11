// Stage 2: every decomposing WDS pair's two components bound to Gaia DR3 / HIP, audited, as DecomposedPairs. See README.md.

import type { ComponentKey } from '../component-tokens-pure';
import { pairRowKey } from '../component-tokens-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { ManifestStar } from '../load/manifest-stars-pure';
import type { ReferenceCatalogs } from '../load/reference-catalogs';
import type { SimbadWdsXid } from '../load/simbad-pure';
import type { Orb6Entry, WdsPair } from '../../wds/wds-pure';
import { fold } from '../../util/counts/tally-pure';
import {
  auditBindingIntegrity, bindingAuditSourceIds,
  enforceBindingVerdicts, verdictTouches, type BindingVerdict, type VerdictTouch,
} from './binding-audit/binding-audit-pure';
import {
  groupOrb6ByPair, resolveComponent, resolveViaCcdm, resolveViaPosition, resolveViaSimbad,
} from './cascade-pure';
import {
  STAGE2_GATES, decompose, freezePairs, type DecomposedPair, type ResolvedComponent, type Stage2Gate, type Stage2Refusal,
} from './components-pure';
import {
  inheritParentSimbadSources, propagateIdentities, seedSynthesizedComponentBindings, smearIfSeeded,
} from './propagate-pure';
import {
  placeHipsOnHipparcosReference, refuseCrosswalkHipsTheManifestPlaces, refuseHipsOfDisjointStars, simbadSourceLetters,
} from './sibling-identity-pure';

export interface CascadeInputs {
  readonly pairs: readonly WdsPair[];
  readonly orb6: readonly Orb6Entry[];
  readonly indices: IdentifierIndices;
  readonly manifestStars: readonly ManifestStar[];
  readonly simbadWdsXids: ReadonlyMap<ComponentKey, SimbadWdsXid>;
}

export function resolveCascade(
  inputs: CascadeInputs,
): { pairs: readonly DecomposedPair[]; refusals: readonly Stage2Refusal[] } {
  const orb6ByPair = groupOrb6ByPair(inputs.orb6);
  const simbadLetters = simbadSourceLetters(inputs.simbadWdsXids);
  const offCoord: Stage2Refusal[] = [];
  const first = decompose(inputs.pairs, (pair, token, isPrimary) => {
    const { component, refused } = resolveComponent(
      pair, token, isPrimary, orb6ByPair.get(pairRowKey(pair.wdsId, pair.components)) ?? [], inputs.indices,
      simbadLetters,
    );
    offCoord.push(...refused);
    return component;
  });
  const simbad = resolveViaSimbad(first, inputs.simbadWdsXids);
  const ccdm = resolveViaCcdm(simbad, inputs.indices, simbadLetters);
  const position = resolveViaPosition(ccdm.pairs, inputs.manifestStars);
  return {
    pairs: propagateIdentities(position.pairs),
    refusals: [...offCoord, ...ccdm.rejected, ...position.rejected],
  };
}

export interface Stage2Result {
  readonly pairs: readonly DecomposedPair[];
  /** One per candidate a cascade gate refused, in gate order. */
  readonly refusals: readonly Stage2Refusal[];
  /** Synthesized pairs' components the seeding pass bound. */
  readonly synthesizedSeeds: readonly ResolvedComponent[];
  readonly verdicts: readonly BindingVerdict[];
  readonly touches: readonly VerdictTouch[];
}

export function resolveStage2(reference: ReferenceCatalogs): Stage2Result {
  const cascade = resolveCascade(reference);
  const seeds = seedSynthesizedComponentBindings(
    cascade.pairs, [...reference.synthesizedOrb6Pairs, ...reference.synthesizedMscPairs],
  );
  const inherited = smearIfSeeded(inheritParentSimbadSources(seeds.pairs, reference.simbadWdsXids));
  const audit = auditBindingIntegrity(inherited, reference.indices, reference.simbadWdsXids);
  const disjoint = refuseHipsOfDisjointStars(
    enforceBindingVerdicts(audit, reference.indices), reference.indices, reference.simbadWdsXids, reference.orb6,
  );
  const manifestHips = refuseCrosswalkHipsTheManifestPlaces(disjoint.pairs, reference.indices);
  const hipparcosHips = placeHipsOnHipparcosReference(manifestHips.pairs, reference.indices);
  return Object.freeze({
    pairs: freezePairs(hipparcosHips.pairs),
    refusals: Object.freeze([...cascade.refusals, ...disjoint.refused, ...manifestHips.refused, ...hipparcosHips.refused]),
    synthesizedSeeds: Object.freeze([...seeds.seeded]),
    verdicts: Object.freeze([...audit.verdicts]),
    touches: Object.freeze(verdictTouches(audit)),
  });
}

/** Refused and weighed sources stay in: binding-audit/README.md#binding-integrity-audit-enforced */
export function astrometryRequestIds(result: Stage2Result, indices: IdentifierIndices): Set<string> {
  const ids = new Set<string>();
  for (const p of result.pairs) {
    for (const c of [p.primary, p.secondary]) if (c.gaia !== null) ids.add(c.gaia.value);
  }
  for (const r of [...indices.xwalkMagRejected, ...indices.athygGaiaMagRejected]) ids.add(r.sourceId);
  for (const id of bindingAuditSourceIds(result.verdicts)) ids.add(id);
  return ids;
}

export function refusalTally(result: Stage2Result): Record<Stage2Gate, number> {
  return fold(STAGE2_GATES, result.refusals, (r) => r.gate);
}
