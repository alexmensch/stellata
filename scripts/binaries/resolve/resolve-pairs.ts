// Stage 2: every decomposing WDS pair's two components bound to Gaia DR3 / HIP, audited, as DecomposedPairs. See README.md.

import { placedSourceAt } from './identifier-position-pure';
import { compareAnchorRank, componentKey, pairRowKey, tokenLetters, type ComponentKey } from '../component-tokens-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { ManifestStar } from '../load/manifest-stars-pure';
import type { ReferenceCatalogs } from '../load/reference-catalogs';
import type { SimbadWdsXid } from '../load/simbad-pure';
import type { Orb6Entry, WdsPair } from '../../wds/wds-pure';
import { fold } from '../../util/counts/tally-pure';
import { groupBy, pushTo } from '../../util/map-buckets-pure';
import type { GaiaVia, IdOrigin } from '../multiples-record-pure';
import {
  auditBindingIntegrity, bindingAuditSourceIds,
  enforceBindingVerdicts, verdictTouches, type BindingVerdict, type VerdictTouch,
} from './binding-audit/binding-audit-pure';
import { groupOrb6ByPair } from '../orbits/catalog-elements-pure';
import {
  resolveViaCcdm, resolveViaOrb6, resolveViaPosition, resolveViaSimbad,
} from './cascade-pure';
import { componentsOf,
  STAGE2_GATES, decompose, freezePairs, unresolvedComponent, working,
  type DecomposedPair, type Draft, type DraftPair, type RefusalSite, type ResolvedComponent, type Stage2Gate, type Stage2Refusal,
} from './components-pure';
import {
  inheritParentStars, propagateIdentities, seedSynthesizedComponentBindings, smearIfSeeded,
} from './propagate-pure';
import { holdsAsOwn, primaryLetter } from './assignment/letters-pure';
import { buildStarAssignment, type AssignmentInputs, type StarAssignment } from './assignment/star-assignment-pure';
import { reletterSimbad, type ReletteredSimbad } from './simbad-letters-pure';
import { dropHip, starBinder, viaOfRank, type StarBinder } from './star-value-pure';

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

/** One run's star-to-letter assignment, and the binder every pass binds through, each refusal recorded once however many passes repeat it. */
export function stage2Binder(inputs: AssignmentInputs): Stage2Binder {
  const assignment = buildStarAssignment(inputs);
  const refusals: Stage2Refusal[] = [];
  const recorded = new Set<string>();
  const binder = starBinder(assignment, (site, r) => {
    const key = [pairRowKey(site.pair.wdsId, site.pair.components), site.component, r.gaia, r.hip, r.route].join('\t');
    if (recorded.has(key)) return;
    recorded.add(key);
    refusals.push({ gate: 'star_of_other_letter', ...site, ...r });
  });
  return { assignment, binder, refusals };
}

export function resolveCascade(
  inputs: CascadeInputs, { assignment, binder, refusals }: Stage2Binder,
): { pairs: readonly DecomposedPair[]; refusals: readonly Stage2Refusal[] } {
  const first = decompose(inputs.pairs, (pair, token, isPrimary) => unresolvedComponent(pair, token, isPrimary));
  const orb6 = resolveViaOrb6(first, groupOrb6ByPair(inputs.orb6), inputs.indices, binder);
  const simbad = resolveViaSimbad(orb6.pairs, inputs.simbadWdsXids, binder);
  const ccdm = resolveViaCcdm(simbad, inputs.indices, binder);
  const position = resolveViaPosition(ccdm, inputs.manifestStars, inputs.indices, binder, assignment);
  const known = bindKnownStars(position, refusals, assignment, binder);
  return { pairs: propagateIdentities(known, binder), refusals: orb6.refused };
}

interface FoundElsewhere {
  readonly letter: string;
  readonly gaia: string;
  readonly hip: number | null;
  readonly via: GaiaVia;
}

/** Per system, the sources a route found on another token than their letter: bound as its copy or to a compound it heads, or refused. */
function foundElsewhere(
  pairs: readonly DraftPair[], refused: readonly Stage2Refusal[], assignment: Pick<StarAssignment, 'sourceOwner'>,
): ReadonlyMap<string, readonly FoundElsewhere[]> {
  const bySystem = new Map<string, FoundElsewhere[]>();
  for (const { pair, primary, secondary } of pairs) {
    for (const { gaia, component } of [primary, secondary]) {
      if (gaia === null) continue;
      const letter = gaia.origin.kind === 'inherited' ? gaia.origin.from : primaryLetter(component);
      if (letter === component) continue;
      const o = assignment.sourceOwner(pair.wdsId, gaia.value);
      pushTo(bySystem, pair.wdsId, { letter, gaia: gaia.value, hip: null, via: o.kind === 'owned' ? viaOfRank(o.owner.rank) : gaia.via });
    }
  }
  for (const r of refused) {
    if (r.gate !== 'star_of_other_letter' || r.gaia === null || r.owner.rank === 'simbad') continue;
    pushTo(bySystem, r.pair.wdsId, { letter: r.owner.letter, gaia: r.gaia, hip: r.hip, via: viaOfRank(r.owner.rank) });
  }
  for (const found of bySystem.values()) found.sort((a, b) => compareAnchorRank(a.letter, b.letter));
  return bySystem;
}

/** README.md#the-order-of-the-passes: an unbound letter takes the source the assignment knows it is, else one a route found for another letter. */
function bindKnownStars(
  pairs: readonly DecomposedPair[], refused: readonly Stage2Refusal[], assignment: StarAssignment, binder: StarBinder,
): readonly DecomposedPair[] {
  /** Compounds a route found another of their own members' stars for: their primary's stands in. */
  const misread = new Set(refused.flatMap((r) => (r.gate === 'star_of_other_letter' && tokenLetters(r.component).has(r.owner.letter[0])
    ? [componentKey(r.pair.wdsId, r.component)] : [])));
  const w = working(pairs);
  const elsewhere = foundElsewhere(w.pairs, refused, assignment);
  for (const { pair, primary, secondary } of w.pairs) {
    for (const c of [primary, secondary]) {
      if (c.gaia !== null) continue;
      const letter = primaryLetter(c.component);
      if (letter !== c.component && !misread.has(componentKey(c.wdsId, c.component))) continue;
      const site = { pair, component: c.component };
      const known = assignment.starOf(c.wdsId, letter);
      const found = elsewhere.get(c.wdsId)?.find((f) => (known === null ? holdsAsOwn(letter, f.letter) : f.gaia === known.source));
      if (known !== null) {
        binder.bind(c, { gaia: known.source, hip: found?.hip ?? null, via: viaOfRank(known.rank) }, site);
      } else if (found !== undefined) {
        binder.bind(c, { gaia: found.gaia, hip: found.hip, via: found.via }, site);
      }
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
  readonly splitCopies: readonly SplitCopy[];
  readonly unconfirmedHips: readonly UnconfirmedHip[];
  /** The Gaia sources Stage 2 bound that no catalogue moves: every position it weighed them at is where Gaia measured them. */
  readonly heldSources: ReadonlySet<string>;
  /** SIMBAD's objects and their spectral types under the letters the assignment gives their stars: what every later stage reads. */
  readonly simbad: ReletteredSimbad;
}

/** Every component holding a source with no HIP takes the HIP whose cross-match is that source, else the one another of the star's letters holds, where the assignment admits it. */
function attachHipsOfSources(pairs: readonly DecomposedPair[], indices: IdentifierIndices, binder: StarBinder): readonly DecomposedPair[] {
  const w = working(pairs);
  const starKey = (c: Draft) => `${c.wdsId}\t${c.gaia!.value}`;
  const heldHips = new Map(w.components.flatMap((c) => (
    c.gaia?.origin.kind === 'own' && c.hip?.origin.kind === 'own' ? [[starKey(c), c.hip.value] as const] : [])));
  for (const { pair, primary, secondary } of w.pairs) {
    for (const c of [primary, secondary]) {
      const hip = c.gaia === null ? undefined : indices.srcToHip.get(c.gaia.value) ?? heldHips.get(starKey(c));
      if (hip !== undefined) binder.attachHip(c, hip, { pair, component: c.component });
    }
  }
  return w.pairs;
}

/** A copy whose donor turned out to hold another source: two stars under one blend group, seen only once every route has run. */
export interface SplitCopy extends RefusalSite {
  readonly gaia: string;
}

/** README.md#identifier-origins: every marked copy's donor holds what was copied, so one star reads the same on each letter naming it. */
function settleCopies(pairs: readonly DecomposedPair[], binder: StarBinder): { pairs: readonly DecomposedPair[]; splitCopies: readonly SplitCopy[] } {
  const w = working(pairs);
  const splitCopies: SplitCopy[] = [];
  const sides = w.pairs.flatMap(({ pair, primary, secondary }) => [primary, secondary].map((c) => ({ c, site: { pair, component: c.component } })));
  const bySystem = groupBy(sides, ({ c }) => c.wdsId);
  const blendDonors = (c: Draft, origin: IdOrigin | undefined) => (origin?.kind === 'inherited' && origin.how === 'blend'
    ? bySystem.get(c.wdsId)!.filter((d) => holdsAsOwn(d.c.component, origin.from)) : []);
  for (const { c, site } of sides) {
    const donors = blendDonors(c, c.gaia?.origin);
    if (donors.length === 0 || donors.some((d) => d.c.gaia?.value === c.gaia!.value)) continue;
    const unbound = donors.filter((d) => d.c.gaia === null);
    if (unbound.length === 0) {
      binder.ownCopiedSource(c);
      splitCopies.push({ ...site, gaia: c.gaia!.value });
    }
    for (const d of unbound) binder.bind(d.c, { gaia: c.gaia!.value, hip: null, via: c.gaia!.via }, d.site);
  }
  for (const { c } of sides) {
    const donors = blendDonors(c, c.hip?.origin);
    if (donors.length === 0 || donors.some((d) => d.c.hip?.value === c.hip!.value)) continue;
    const hip = c.hip!.value;
    const took = donors.filter((d) => d.c.hip === null && binder.bind(d.c, { gaia: null, hip, route: 'hip_of_source' }, d.site));
    if (took.length === 0) dropHip(c);
  }
  return { pairs: w.pairs, splitCopies };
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
  const inherited = smearIfSeeded(inheritParentStars(seeds.pairs, assignment, binder), binder);
  const audit = auditBindingIntegrity(inherited, reference.indices, assignment);
  const enforced = enforceBindingVerdicts(audit, reference.indices, binder, new Set(refusals.map((r) => r.pair.wdsId)));
  const settled = settleCopies(attachHipsOfSources(enforced, reference.indices, binder), binder);
  const pairs = freezePairs(settled.pairs);
  return Object.freeze({
    pairs,
    refusals: Object.freeze([...cascade.refusals, ...refusals]),
    synthesizedSeeds: Object.freeze([...seeds.seeded]),
    verdicts: Object.freeze([...audit.verdicts]),
    touches: Object.freeze(verdictTouches(audit)),
    splitCopies: Object.freeze([...settled.splitCopies]),
    unconfirmedHips: Object.freeze(unconfirmedHips(pairs, assignment)),
    heldSources: new Set(componentsOf(pairs).flatMap(({ gaia }) => (
      gaia !== null && placedSourceAt(gaia.value, reference.indices)?.by === 'held_where_measured' ? [gaia.value] : []))),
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
