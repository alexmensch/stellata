// Stage 2: every decomposing WDS pair's two components bound to Gaia DR3 / HIP, audited, as DecomposedPairs. See README.md.

import type { ComponentKey } from '../component-tokens-pure';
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
  groupOrb6ByPair, resolveViaCcdm, resolveViaOrb6, resolveViaPosition, resolveViaSimbad,
} from './cascade-pure';
import {
  STAGE2_GATES, decompose, freezePairs, unresolvedComponent, working,
  type DecomposedPair, type RefusalSite, type ResolvedComponent, type Stage2Gate, type Stage2Refusal,
} from './components-pure';
import {
  inheritParentSimbadSources, propagateIdentities, seedSynthesizedComponentBindings, smearIfSeeded,
} from './propagate-pure';
import { buildStarAssignment, type AssignmentInputs, type OwnerRank, type StarAssignment } from './assignment/star-assignment-pure';
import { starBinder, type StarBinder } from './star-value-pure';

export interface CascadeInputs {
  readonly pairs: readonly WdsPair[];
  readonly orb6: readonly Orb6Entry[];
  readonly indices: IdentifierIndices;
  readonly manifestStars: readonly ManifestStar[];
  readonly simbadWdsXids: ReadonlyMap<ComponentKey, SimbadWdsXid>;
}

/** One run's star-to-letter assignment, and the binder every pass binds through, its refusals collected. */
export function stage2Binder(inputs: AssignmentInputs): { assignment: StarAssignment; binder: StarBinder; refusals: Stage2Refusal[] } {
  const assignment = buildStarAssignment(inputs);
  const refusals: Stage2Refusal[] = [];
  const binder = starBinder(assignment, (site, r) => refusals.push({ gate: 'star_of_other_letter', ...site, ...r }));
  return { assignment, binder, refusals };
}

export function resolveCascade(
  inputs: CascadeInputs, binder: StarBinder, refused: readonly Stage2Refusal[],
): { pairs: readonly DecomposedPair[]; refusals: readonly Stage2Refusal[] } {
  const first = decompose(inputs.pairs, (pair, token, isPrimary) => unresolvedComponent(pair, token, isPrimary));
  const orb6 = resolveViaOrb6(first, groupOrb6ByPair(inputs.orb6), inputs.indices, binder);
  const simbad = resolveViaSimbad(orb6.pairs, inputs.simbadWdsXids, binder);
  const ccdm = resolveViaCcdm(simbad, inputs.indices, binder);
  const position = resolveViaPosition(ccdm, inputs.manifestStars, binder);
  const reassigned = reassignRefusedSources(position, refused, binder);
  return { pairs: propagateIdentities(reassigned, binder), refusals: orb6.refused };
}

/** A measured owner's ranks: a refused source these place goes to that letter. */
const MEASURED: ReadonlySet<OwnerRank> = new Set(['hipparcos_reference', 'hipparcos_geometry', 'position']);

/** README.md#one-star-value: a source a route found for the wrong letter binds to the letter a measurement gives it. */
function reassignRefusedSources(
  pairs: readonly DecomposedPair[], refused: readonly Stage2Refusal[], binder: StarBinder,
): readonly DecomposedPair[] {
  const bySystemLetter = new Map<string, { gaia: string; hip: number | null }>();
  for (const r of refused) {
    if (r.gate !== 'star_of_other_letter' || r.gaia === null || !MEASURED.has(r.owner.rank)) continue;
    const key = `${r.pair.wdsId}\t${r.owner.letter}`;
    if (!bySystemLetter.has(key)) bySystemLetter.set(key, { gaia: r.gaia, hip: r.hip });
  }
  const w = working(pairs);
  for (const { pair, primary, secondary } of w.pairs) {
    for (const c of [primary, secondary]) {
      const found = c.gaia === null ? bySystemLetter.get(`${c.wdsId}\t${c.component}`) : undefined;
      if (found !== undefined) binder.bind(c, { ...found, via: 'position_reassigned' }, { pair, component: c.component });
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
  const { assignment, binder, refusals } = stage2Binder(reference);
  const cascade = resolveCascade(reference, binder, refusals);
  const seeds = seedSynthesizedComponentBindings(
    cascade.pairs, [...reference.synthesizedOrb6Pairs, ...reference.synthesizedMscPairs], binder,
  );
  const inherited = smearIfSeeded(inheritParentSimbadSources(seeds.pairs, reference.simbadWdsXids, binder), binder);
  const audit = auditBindingIntegrity(inherited, reference.indices, reference.simbadWdsXids);
  const enforced = enforceBindingVerdicts(audit, reference.indices, binder);
  const pairs = freezePairs(attachHipsOfSources(enforced, reference.indices, binder));
  return Object.freeze({
    pairs,
    refusals: Object.freeze([...cascade.refusals, ...refusals]),
    synthesizedSeeds: Object.freeze([...seeds.seeded]),
    verdicts: Object.freeze([...audit.verdicts]),
    touches: Object.freeze(verdictTouches(audit)),
    unconfirmedHips: Object.freeze(unconfirmedHips(pairs, assignment)),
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
