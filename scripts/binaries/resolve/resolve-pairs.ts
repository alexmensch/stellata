// Stage 2: every decomposing WDS pair's two components bound to Gaia DR3 / HIP, audited, as DecomposedPairs. See README.md.

import { compareAnchorRank, componentKey, type ComponentKey } from '../component-tokens-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { ManifestStar } from '../load/manifest-stars-pure';
import type { ReferenceCatalogs } from '../load/reference-catalogs';
import type { SimbadWdsXid } from '../load/simbad-pure';
import type { Orb6Entry, WdsPair } from '../../wds/wds-pure';
import { fold } from '../../util/counts/tally-pure';
import { pushTo } from '../../util/map-buckets-pure';
import {
  auditBindingIntegrity, bindingAuditSourceIds,
  enforceBindingVerdicts, verdictTouches, type BindingVerdict, type VerdictTouch,
} from './binding-audit/binding-audit-pure';
import { groupOrb6ByPair } from '../orbits/catalog-elements-pure';
import {
  resolveViaCcdm, resolveViaOrb6, resolveViaPosition, resolveViaSimbad,
} from './cascade-pure';
import {
  STAGE2_GATES, decompose, freezePairs, unresolvedComponent, working,
  type DecomposedPair, type RefusalSite, type ResolvedComponent, type Stage2Gate, type Stage2Refusal,
} from './components-pure';
import {
  inheritParentSimbadSources, propagateIdentities, seedSynthesizedComponentBindings, smearIfSeeded,
} from './propagate-pure';
import { holdsAsOwn, primaryLetter } from './assignment/letters-pure';
import { buildStarAssignment, type AssignmentInputs, type OwnerRank, type StarAssignment } from './assignment/star-assignment-pure';
import { reletterSimbad } from './simbad-letters-pure';
import { starBinder, type StarBinder } from './star-value-pure';

export interface CascadeInputs {
  readonly pairs: readonly WdsPair[];
  readonly orb6: readonly Orb6Entry[];
  readonly indices: IdentifierIndices;
  readonly manifestStars: readonly ManifestStar[];
  readonly simbadWdsXids: ReadonlyMap<ComponentKey, SimbadWdsXid>;
}

export interface Stage2Binder {
  readonly assignment: StarAssignment;
  readonly binder: StarBinder;
  readonly refusals: readonly Stage2Refusal[];
}

/** One run's star-to-letter assignment, and the binder every pass binds through, its refusals collected. */
export function stage2Binder(inputs: AssignmentInputs): Stage2Binder {
  const assignment = buildStarAssignment(inputs);
  const refusals: Stage2Refusal[] = [];
  const binder = starBinder(assignment, (site, r) => refusals.push({ gate: 'star_of_other_letter', ...site, ...r }));
  return { assignment, binder, refusals };
}

export function resolveCascade(
  inputs: CascadeInputs, { assignment, binder, refusals }: Stage2Binder,
): { pairs: readonly DecomposedPair[]; refusals: readonly Stage2Refusal[] } {
  const first = decompose(inputs.pairs, (pair, token, isPrimary) => unresolvedComponent(pair, token, isPrimary));
  const orb6 = resolveViaOrb6(first, groupOrb6ByPair(inputs.orb6), inputs.indices, binder);
  const simbad = resolveViaSimbad(orb6.pairs, inputs.simbadWdsXids, binder);
  const ccdm = resolveViaCcdm(simbad, inputs.indices, binder);
  const position = resolveViaPosition(ccdm, inputs.manifestStars, binder);
  const reassigned = bindMeasuredSources(position, refusals, assignment, binder);
  return { pairs: propagateIdentities(reassigned, binder), refusals: orb6.refused };
}

/** A measured owner's ranks: a refused source these place goes to that letter. */
const MEASURED: ReadonlySet<OwnerRank> = new Set(['position', 'blend_primary']);

/** README.md#the-order-of-the-passes: an unbound letter takes the source the assignment knows it is, or one a route found for another letter. */
function bindMeasuredSources(
  pairs: readonly DecomposedPair[], refused: readonly Stage2Refusal[], assignment: StarAssignment, binder: StarBinder,
): readonly DecomposedPair[] {
  const proposed = new Set(refused.map((r) => componentKey(r.pair.wdsId, r.component)));
  const refusedBySystem = new Map<string, { letter: string; gaia: string; hip: number | null }[]>();
  for (const r of refused) {
    if (r.gate !== 'star_of_other_letter' || r.gaia === null || !MEASURED.has(r.owner.rank)) continue;
    pushTo(refusedBySystem, r.pair.wdsId, { letter: r.owner.letter, gaia: r.gaia, hip: r.hip });
  }
  for (const found of refusedBySystem.values()) found.sort((a, b) => compareAnchorRank(a.letter, b.letter));
  const w = working(pairs);
  for (const { pair, primary, secondary } of w.pairs) {
    for (const c of [primary, secondary]) {
      if (c.gaia !== null) continue;
      const letter = primaryLetter(c.component);
      if (letter !== c.component && !proposed.has(componentKey(c.wdsId, c.component))) continue;
      const known = assignment.starOf(c.wdsId, letter);
      const found = refusedBySystem.get(c.wdsId)?.find((r) => holdsAsOwn(letter, r.letter)) ?? (known === null ? undefined : { gaia: known, hip: null });
      if (found !== undefined) binder.bind(c, { gaia: found.gaia, hip: found.hip, via: 'position_reassigned' }, { pair, component: c.component });
    }
  }
  return w.pairs;
}

/** A HIP Stage 2 holds on a Hipparcos letter no measurement translated into WDS's. */
export interface UnconfirmedHip extends RefusalSite {
  readonly hip: number;
  readonly letter: string;
}

export interface Stage2Result {
  readonly pairs: readonly DecomposedPair[];
  /** One per candidate a gate refused, in pass order. */
  readonly refusals: readonly Stage2Refusal[];
  /** Synthesized pairs' components the seeding pass bound. */
  readonly synthesizedSeeds: readonly ResolvedComponent[];
  readonly verdicts: readonly BindingVerdict[];
  readonly touches: readonly VerdictTouch[];
  readonly unconfirmedHips: readonly UnconfirmedHip[];
  /** SIMBAD's objects and their spectral types under the letters the assignment gives their stars: what every later stage reads. */
  readonly simbad: ReturnType<typeof reletterSimbad>;
}

/** Every component holding a source with no HIP takes the HIP whose cross-match is that source, where the assignment admits it. */
function attachHipsOfSources(pairs: readonly DecomposedPair[], indices: IdentifierIndices, binder: StarBinder): readonly DecomposedPair[] {
  const w = working(pairs);
  for (const { pair, primary, secondary } of w.pairs) {
    for (const c of [primary, secondary]) {
      const hip = c.gaia === null ? undefined : indices.srcToHip.get(c.gaia.value);
      if (hip !== undefined) binder.attachHip(c, hip, { pair, component: c.component });
    }
  }
  return w.pairs;
}

function unconfirmedHips(pairs: readonly DecomposedPair[], assignment: StarAssignment): UnconfirmedHip[] {
  return pairs.flatMap(({ pair, primary, secondary }) => [primary, secondary].flatMap((c) => {
    if (c.hip === null) return [];
    const o = assignment.hipOwner(c.wdsId, c.hip.value);
    return o.kind === 'owned' && !o.owner.confirmed
      ? [{ pair, component: c.component, hip: c.hip.value, letter: o.owner.letter }]
      : [];
  }));
}

export function resolveStage2(reference: ReferenceCatalogs): Stage2Result {
  const run = stage2Binder(reference);
  const { assignment, binder, refusals } = run;
  const cascade = resolveCascade(reference, run);
  const seeds = seedSynthesizedComponentBindings(
    cascade.pairs, [...reference.synthesizedOrb6Pairs, ...reference.synthesizedMscPairs], binder,
  );
  const inherited = smearIfSeeded(inheritParentSimbadSources(seeds.pairs, reference.simbadWdsXids, binder), binder);
  const audit = auditBindingIntegrity(inherited, reference.indices, reference.simbadWdsXids);
  const enforced = enforceBindingVerdicts(audit, reference.indices, binder, new Set(refusals.map((r) => r.pair.wdsId)));
  const pairs = freezePairs(attachHipsOfSources(enforced, reference.indices, binder));
  return Object.freeze({
    pairs,
    refusals: Object.freeze([...cascade.refusals, ...refusals]),
    synthesizedSeeds: Object.freeze([...seeds.seeded]),
    verdicts: Object.freeze([...audit.verdicts]),
    touches: Object.freeze(verdictTouches(audit)),
    unconfirmedHips: Object.freeze(unconfirmedHips(pairs, assignment)),
    simbad: reletterSimbad(reference.simbadWdsXids, reference.indices.simbadWdsSpectra, assignment),
  });
}

/** Refused and weighed sources stay in — the assignment places a source by its astrometry: binding-audit/README.md#binding-integrity-audit-enforced */
export function astrometryRequestIds(result: Stage2Result, indices: IdentifierIndices): Set<string> {
  const ids = new Set<string>();
  for (const p of result.pairs) {
    for (const c of [p.primary, p.secondary]) if (c.gaia !== null) ids.add(c.gaia.value);
  }
  for (const r of [...indices.xwalkMagRejected, ...indices.athygGaiaMagRejected]) ids.add(r.sourceId);
  for (const id of bindingAuditSourceIds(result.verdicts)) ids.add(id);
  for (const r of result.refusals) if (r.gate === 'star_of_other_letter' && r.gaia !== null) ids.add(r.gaia);
  return ids;
}

export function refusalTally(result: Stage2Result): Record<Stage2Gate, number> {
  return fold(STAGE2_GATES, result.refusals, (r) => r.gate);
}
