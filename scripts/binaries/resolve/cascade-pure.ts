// The Stage 2 cascade's tiers: ORB6 HIP, manifest HIP, SIMBAD cross-ID, CCDM sibling, manifest position. See README.md.

import {
  directionAtEpoch, unitVectorFromRaDec, type SkyPosition, type UnitVector,
} from '../../../src/astro-core/equatorial-basis';
import {
  canonicalCompLetter, componentKey, pairComponentTokens, pairRowKey, type ComponentKey, type PairRowKey,
} from '../component-tokens-pure';
import { HIP2_REF_EPOCH } from '../../catalog/distance/direction-cascade';
import type { IdentifierIndices } from '../load/indices-pure';
import type { ManifestStar } from '../load/manifest-stars-pure';
import type { SimbadWdsXid } from '../load/simbad-pure';
import { measuredOffset, splitComponents, type Orb6Entry, type WdsPair } from '../../wds/wds-pure';
import {
  WDS_PRECISE_COORD_EPOCH, chordSqForTolerance, directionsWithin, predictSecondaryPosition, unitChordSq,
} from '../sky-geometry-pure';
import { POSITION_MATCH_TOLERANCE_ARCSEC, pairPositionMatches } from './position-match-pure';
import { ARBITRATION_RUNNERUP_FACTOR } from './binding-audit/binding-audit-pure';
import {
  componentSides, findOwningPair, own, ownGaia, pairRows, pairsByDiscoverer, unresolvedComponent, working,
  type DecomposedPair, type Draft, type ResolvedComponent,
} from './components-pure';
import {
  buildSystemHipClaims, claimHip, hipClaimedByDisjointLetter, sourceClaimedByDisjointLetter, tokensShareIdentity,
  type HipClaims, type SimbadSourceLetters,
} from './sibling-identity-pure';
import { groupBy } from '../../util/map-buckets-pure';

export const CASCADE_GATES = [
  'orb6_hip_off_coord', 'manifest_hip_sibling_claimed', 'ccdm_sibling_owned', 'position_match_sibling_claimed',
  'hip_of_disjoint_star', 'hip_manifest_elsewhere',
] as const;
export type CascadeGate = (typeof CASCADE_GATES)[number];

/** A candidate HIP a cascade gate refused for one side of one pair row. */
export interface CascadeRefusal {
  readonly gate: CascadeGate;
  readonly pair: WdsPair;
  /** As the components field writes it. */
  readonly component: string;
  readonly hip: number;
}

export function groupOrb6ByPair(orb6: readonly Orb6Entry[]): ReadonlyMap<PairRowKey, readonly Orb6Entry[]> {
  return groupBy(orb6, (e) => pairRowKey(e.wdsId, e.components));
}

type HipSource =
  | { readonly kind: 'none' }
  | { readonly kind: 'bound'; readonly gaia: string }
  | { readonly kind: 'sibling_claimed' };

interface HipSourceQuery {
  readonly hip: number;
  readonly wdsId: string;
  readonly token: string;
}

/** The manifest's source for the HIP, refused when SIMBAD gives it only to letters hierarchy-disjoint from the token. */
function manifestSourceForHip(q: HipSourceQuery, indices: IdentifierIndices, letters: SimbadSourceLetters): HipSource {
  const gaia = indices.hipToManifestGaia.get(q.hip);
  if (gaia === undefined) return { kind: 'none' };
  return sourceClaimedByDisjointLetter(letters, q.wdsId, gaia, q.token) ? { kind: 'sibling_claimed' } : { kind: 'bound', gaia };
}

/** Gaia's HIP cross-walk, unguarded, then the guarded manifest source. */
function ccdmSourceForHip(q: HipSourceQuery, indices: IdentifierIndices, letters: SimbadSourceLetters): HipSource {
  const gaia = indices.hipToGaia.get(q.hip);
  return gaia === undefined ? manifestSourceForHip(q, indices, letters) : { kind: 'bound', gaia };
}

/** ε Equ's ORB6 row lists HIP 103579, ~40° away, for its HIP 103569: 5′
 *  clears any PM / epoch residual and is far inside the smallest such typo. */
export const ORB6_HIP_COORD_SANITY_TOLERANCE_ARCSEC = 300.0;

/** The HIP's Hipparcos-2 position, else its Gaia source's, at the WDS coordinate epoch. */
function hipDirection(hip: number, indices: IdentifierIndices): UnitVector | null {
  const hip2 = indices.hipToHip2.get(hip);
  if (hip2 !== undefined) {
    return directionAtEpoch(
      { raDeg: hip2.raDeg, decDeg: hip2.decDeg },
      { pmRaMasyr: hip2.pmRaMasyr, pmDecMasyr: hip2.pmDeMasyr },
      HIP2_REF_EPOCH, WDS_PRECISE_COORD_EPOCH,
    );
  }
  const gaia = indices.hipToGaia.get(hip);
  const astro = gaia === undefined ? undefined : indices.srcToAstrometry.get(gaia);
  if (astro === undefined) return null;
  return directionAtEpoch(
    { raDeg: astro.raDeg, decDeg: astro.decDeg },
    { pmRaMasyr: astro.pmraMasyr, pmDecMasyr: astro.pmdecMasyr },
    astro.refEpoch, WDS_PRECISE_COORD_EPOCH,
  );
}

/** Only a positive mismatch refutes: no pair coord or no HIP position trusts ORB6. */
function orb6HipMatchesPairCoord(hip: number, pair: WdsPair, indices: IdentifierIndices): boolean {
  if (pair.precise === null) return true;
  const dir = hipDirection(hip, indices);
  return dir === null || directionsWithin(
    dir, unitVectorFromRaDec(pair.precise.raDeg, pair.precise.decDeg), ORB6_HIP_COORD_SANITY_TOLERANCE_ARCSEC,
  );
}

/** The HIP-anchored prefix: `orb6_hip` (primaries only — ORB6's one HIP per
 *  row is the primary's), then `manifest_hip` through the HIP, unless SIMBAD
 *  gives that source to a hierarchy-disjoint letter. A HIP failing the
 *  coordinate check is dropped outright, so it rides no later tier either.
 *  Unresolved keeps the first surviving HIP for Stage 3. */
export function resolveComponent(
  pair: WdsPair, component: string, isPrimary: boolean,
  orb6ForPair: readonly Orb6Entry[], indices: IdentifierIndices, simbadLetters: SimbadSourceLetters,
): { component: ResolvedComponent; refused: readonly CascadeRefusal[] } {
  const base = unresolvedComponent(pair, component, isPrimary);
  const candidates: number[] = [];
  const refused: CascadeRefusal[] = [];
  const hdByHip = new Map<number, number | null>();
  const bound = (c: ResolvedComponent) => ({ component: c, refused });
  if (isPrimary) {
    for (const e of orb6ForPair) {
      if (e.hip === null) continue;
      if (!orb6HipMatchesPairCoord(e.hip, pair, indices)) {
        if (!refused.some((r) => r.hip === e.hip)) refused.push({ gate: 'orb6_hip_off_coord', pair, component, hip: e.hip });
        continue;
      }
      candidates.push(e.hip);
      if (!hdByHip.has(e.hip)) hdByHip.set(e.hip, e.hd);
      const gaia = indices.hipToGaia.get(e.hip);
      if (gaia !== undefined) return bound({ ...base, gaia: ownGaia(gaia, 'orb6_hip'), hip: own(e.hip), hd: hdByHip.get(e.hip)! });
    }
  }
  for (const hip of candidates) {
    const source = manifestSourceForHip({ hip, wdsId: pair.wdsId, token: component }, indices, simbadLetters);
    if (source.kind === 'sibling_claimed') {
      refused.push({ gate: 'manifest_hip_sibling_claimed', pair, component, hip });
      continue;
    }
    if (source.kind === 'bound') {
      return bound({ ...base, gaia: ownGaia(source.gaia, 'manifest_hip'), hip: own(hip), hd: hdByHip.get(hip)! });
    }
  }
  return bound(candidates.length === 0 ? base : { ...base, hip: own(candidates[0]), hd: hdByHip.get(candidates[0])! });
}

/** A SIMBAD cross-ID for a still-unbound component: its DR3 source binds as
 *  `simbad_xid`; a HIP with no source (α Cen's saturation gap) binds the HIP only. */
export function resolveViaSimbad(
  pairs: readonly DecomposedPair[], xids: ReadonlyMap<ComponentKey, SimbadWdsXid>,
): readonly DecomposedPair[] {
  const w = working(pairs);
  for (const c of w.components) {
    if (c.gaia !== null) continue;
    const xid = xids.get(componentKey(c.wdsId, c.component));
    if (xid === undefined) continue;
    if (xid.gaiaSourceId !== null) {
      c.gaia = ownGaia(xid.gaiaSourceId, 'simbad_xid');
    }
    if (c.hip === null && xid.hip !== null) c.hip = own(xid.hip);
  }
  return w.pairs;
}

/** CCDM's candidates are a system's few HIPs, so a window wider than the
 *  position tier's stays unambiguous. */
export const CCDM_POSITION_MATCH_TOLERANCE_ARCSEC = 10.0;

export const CCDM_SIBLING_OWNERSHIP_DECISIVENESS = 1 / ARBITRATION_RUNNERUP_FACTOR;

/** wds_id → letter → its best-known position: a primary's precise coord
 *  over a (ρ, θ)-predicted secondary. ρ = 0 predicts nothing. */
export function buildSystemLetterPositions(
  pairs: readonly WdsPair[],
): ReadonlyMap<string, ReadonlyMap<string, SkyPosition>> {
  const out = new Map<string, Map<string, SkyPosition>>();
  const predicted = new Set<string>();
  for (const pair of pairs) {
    if (pair.precise === null) continue;
    const tokens = pairComponentTokens(pair.components);
    if (tokens === null) continue;
    const [primary, secondary] = tokens;
    let letters = out.get(pair.wdsId);
    if (!letters) out.set(pair.wdsId, (letters = new Map()));
    const primaryKey = componentKey(pair.wdsId, primary);
    if (!letters.has(primary) || predicted.has(primaryKey)) {
      letters.set(primary, pair.precise);
      predicted.delete(primaryKey);
    }
    const offset = measuredOffset(pair);
    if (!letters.has(secondary) && offset !== null) {
      letters.set(secondary, predictSecondaryPosition(pair.precise, offset));
      predicted.add(componentKey(pair.wdsId, secondary));
    }
  }
  return out;
}

function siblingLetterOwnsCandidate(
  cand: UnitVector, queryChordSq: number, token: string, partner: string,
  letterPositions: ReadonlyMap<string, SkyPosition>,
): boolean {
  const decisivenessSq = CCDM_SIBLING_OWNERSHIP_DECISIVENESS * CCDM_SIBLING_OWNERSHIP_DECISIVENESS;
  for (const [letter, pos] of letterPositions) {
    if (tokensShareIdentity(letter, token) || tokensShareIdentity(letter, partner)) continue;
    if (unitChordSq(unitVectorFromRaDec(pos.raDeg, pos.decDeg), cand) * decisivenessSq < queryChordSq) return true;
  }
  return false;
}

interface CcdmQuery {
  readonly target: SkyPosition;
  readonly candidates: readonly number[];
  readonly wdsId: string;
  readonly token: string;
  readonly partner: string;
}

interface CcdmPick {
  readonly hip: number | null;
  readonly gaia: string | null;
  readonly owned: readonly number[];
  readonly siblingClaimed: readonly number[];
}

/** The candidate HIP nearest the target, skipping, and listing, each one a
 *  disjoint letter owns by geometry or by an existing binding, and each whose
 *  manifest source SIMBAD gives a disjoint letter. */
function ccdmCandidateHip(
  q: CcdmQuery, indices: IdentifierIndices, letterPositions: ReadonlyMap<string, SkyPosition> | undefined,
  claims: HipClaims, simbadLetters: SimbadSourceLetters,
): CcdmPick {
  const threshold = chordSqForTolerance(CCDM_POSITION_MATCH_TOLERANCE_ARCSEC);
  const target = unitVectorFromRaDec(q.target.raDeg, q.target.decDeg);
  const ownedHips: number[] = [];
  const claimedHips: number[] = [];
  let best: { hip: number; gaia: string | null; d: number } | null = null;
  for (const hip of q.candidates) {
    const cand = hipDirection(hip, indices);
    if (cand === null) continue;
    const d = unitChordSq(cand, target);
    if (d > threshold) continue;
    const owned = (letterPositions !== undefined && siblingLetterOwnsCandidate(cand, d, q.token, q.partner, letterPositions))
      || hipClaimedByDisjointLetter(claims, q.wdsId, hip, q.token, q.partner);
    if (owned) {
      ownedHips.push(hip);
      continue;
    }
    const source = ccdmSourceForHip({ hip, wdsId: q.wdsId, token: q.token }, indices, simbadLetters);
    if (source.kind === 'sibling_claimed') {
      claimedHips.push(hip);
      continue;
    }
    if (best === null || d < best.d) best = { hip, gaia: source.kind === 'bound' ? source.gaia : null, d };
  }
  return { hip: best?.hip ?? null, gaia: best?.gaia ?? null, owned: ownedHips, siblingClaimed: claimedHips };
}

/** Binds the HIP if none is bound yet; a Gaia source through it tags `ccdm_hip`. */
function bindCcdmHip(c: Draft, hip: number, gaia: string | null): void {
  if (c.hip === null) c.hip = own(hip);
  if (gaia !== null) c.gaia = ownGaia(gaia, 'ccdm_hip');
}

/** The CCDM-sibling tier: the system's CCDM HIPs, nearest the primary's coord
 *  and then the secondary's predicted position, the primary's HIP excluded. A
 *  component already carrying one of them keeps it. ρ = 0 secondaries are
 *  skipped: their prediction sits on the primary. */
export function resolveViaCcdm(
  pairs: readonly DecomposedPair[], indices: IdentifierIndices, simbadLetters: SimbadSourceLetters,
): { pairs: readonly DecomposedPair[]; rejected: readonly CascadeRefusal[] } {
  const w = working(pairs);
  const out = w.components;
  const rejected: CascadeRefusal[] = [];
  if (indices.ccdmToHips.size === 0) return { pairs: w.pairs, rejected };
  const rows = pairRows(pairs);
  const sides = componentSides(pairs);
  const index = pairsByDiscoverer(rows);
  const letterPositions = buildSystemLetterPositions(rows);
  const claims = buildSystemHipClaims(out);
  const primaryHipByPair = new Map<WdsPair, number>();
  const refuse = (i: number, gate: CascadeGate, hip: number) =>
    rejected.push({ gate, pair: sides[i].row, component: out[i].component, hip });
  const ccdmPick = (i: number, q: CcdmQuery): CcdmPick => {
    const pick = ccdmCandidateHip(q, indices, letterPositions.get(q.wdsId), claims, simbadLetters);
    for (const h of pick.owned) refuse(i, 'ccdm_sibling_owned', h);
    for (const h of pick.siblingClaimed) refuse(i, 'manifest_hip_sibling_claimed', h);
    return pick;
  };
  const bindCarried = (i: number, hip: number, token: string) => {
    const source = ccdmSourceForHip({ hip, wdsId: out[i].wdsId, token }, indices, simbadLetters);
    if (source.kind === 'sibling_claimed') refuse(i, 'manifest_hip_sibling_claimed', hip);
    else bindCcdmHip(out[i], hip, source.kind === 'bound' ? source.gaia : null);
  };

  for (const [i, c] of out.entries()) {
    if (c.gaia !== null || !c.isPrimary) continue;
    const pair = findOwningPair(c, index);
    if (pair === null || pair.precise === null) continue;
    const candidates = indices.ccdmToHips.get(pair.wdsId);
    if (!candidates || candidates.length === 0) continue;
    if (c.hip !== null && candidates.includes(c.hip.value)) {
      primaryHipByPair.set(pair, c.hip.value);
      bindCarried(i, c.hip.value, c.component);
      continue;
    }
    const [, partner] = pairComponentTokens(pair.components)!;
    const { hip, gaia } = ccdmPick(i, { target: pair.precise, candidates, wdsId: c.wdsId, token: c.component, partner });
    if (hip === null) continue;
    primaryHipByPair.set(pair, hip);
    bindCcdmHip(c, hip, gaia);
    claimHip(claims, c.wdsId, hip, c.component);
  }

  for (const [i, c] of out.entries()) {
    if (c.gaia !== null || c.isPrimary) continue;
    const pair = findOwningPair(c, index);
    const offset = pair === null ? null : measuredOffset(pair);
    if (pair === null || pair.precise === null || offset === null) continue;
    const candidates = indices.ccdmToHips.get(pair.wdsId);
    if (!candidates || candidates.length === 0) continue;
    const primaryHip = primaryHipByPair.get(pair);
    const narrowed = candidates.filter((h) => h !== primaryHip);
    if (narrowed.length === 0) continue;
    const [primaryToken] = splitComponents(pair.components)!;
    const token = canonicalCompLetter(primaryToken, c.component);
    if (c.hip !== null && narrowed.includes(c.hip.value)) {
      bindCarried(i, c.hip.value, token);
      continue;
    }
    const { hip, gaia } = ccdmPick(i, {
      target: predictSecondaryPosition(pair.precise, offset),
      candidates: narrowed, wdsId: c.wdsId, token, partner: primaryToken,
    });
    if (hip === null) continue;
    bindCcdmHip(c, hip, gaia);
    claimHip(claims, c.wdsId, hip, c.component);
  }
  return { pairs: w.pairs, rejected };
}

export function resolveViaPosition(
  pairs: readonly DecomposedPair[], stars: readonly ManifestStar[],
): { pairs: readonly DecomposedPair[]; rejected: readonly CascadeRefusal[] } {
  const { matches, siblingClaimed } = pairPositionMatches(pairs, stars, { skip: (_i, c) => c.gaia !== null });
  const sides = componentSides(pairs);
  const w = working(pairs);
  const out = w.components;
  const primaryBeyondBlend = new Map<Draft, Draft>(w.pairs
    .filter((p) => p.pair.rhoLast !== null && p.pair.rhoLast > POSITION_MATCH_TOLERANCE_ARCSEC)
    .map((p) => [p.secondary, p.primary]));
  for (const m of matches) {
    if (m.origin.kind !== 'own') continue;
    const c = out[m.componentIdx];
    const star = stars[m.starIdx];
    if (star.gaia !== null && primaryBeyondBlend.get(c)?.gaia?.value === star.gaia) continue;
    if (c.hip === null && star.hip !== null) c.hip = own(star.hip);
    if (star.gaia !== null) c.gaia = ownGaia(star.gaia, star.hasPm ? 'position_pm' : 'position_nopm');
  }
  const rejected = siblingClaimed.map((s): CascadeRefusal => ({
    gate: 'position_match_sibling_claimed', pair: sides[s.componentIdx].row, component: out[s.componentIdx].component, hip: s.hip,
  }));
  return { pairs: w.pairs, rejected };
}
