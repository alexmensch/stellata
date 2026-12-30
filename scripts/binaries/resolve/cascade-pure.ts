// The Stage 2 cascade's routes: ORB6 HIP, manifest HIP, SIMBAD cross-ID, CCDM sibling, manifest position, each proposing through the star-to-letter assignment. See README.md.

import { unitVectorFromRaDec, type SkyPosition } from '../../../src/astro-core/equatorial-basis';
import { componentKey, pairRowKey, type ComponentKey, type PairRowKey } from '../component-tokens-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { Placed } from '../../catalog/measured-position/measured-position-pure';
import type { GaiaVia } from '../multiples-record-pure';
import type { ManifestStar } from '../load/manifest-stars-pure';
import type { SimbadWdsXid } from '../load/simbad-pure';
import { measuredOffset, type Orb6Entry, type WdsPair } from '../../wds/wds-pure';
import {
  chordSqForTolerance, directionsWithin, predictSecondaryPosition, unitChordSq,
} from '../sky-geometry-pure';
import { cataloguedShares, catalogueMagnitudes, companionEvidence, companionStar } from './companion-match/companion-match-pure';
import { buildStarGrid, nearestStar } from './position-match-pure';
import {
  componentSides, findOwningPair, ownGaia, ownValue, pairRows, pairsByDiscoverer, valueOf, working,
  type DecomposedPair, type Draft, type HipRefusal, type ResolvedComponent,
} from './components-pure';
import { heldStarPosition, placedHipAt } from './identifier-position-pure';
import { foundSource, viaOfRank, type StarBinder } from './star-value-pure';
import type { StarAssignment } from './assignment/star-assignment-pure';

/** A star measured at the WDS epoch itself needed no motion, and has none. */
const VIA_OF_PLACED = { motion: 'position_pm', own_epoch: 'position_nopm', held_where_measured: 'position_nopm' } as const satisfies Record<Placed['by'], GaiaVia>;

/** ε Equ's ORB6 row lists HIP 103579, ~40° away, for its HIP 103569: 5′
 *  clears any PM / epoch residual and is far inside the smallest such typo. */
export const ORB6_HIP_COORD_SANITY_TOLERANCE_ARCSEC = 300.0;

/** Only a positive mismatch refutes: no pair coord or no HIP position trusts ORB6. */
function orb6HipMatchesPairCoord(hip: number, pair: WdsPair, indices: IdentifierIndices): boolean {
  if (pair.precise === null) return true;
  const dir = placedHipAt(hip, indices)?.direction ?? null;
  return dir === null || directionsWithin(
    dir, unitVectorFromRaDec(pair.precise.raDeg, pair.precise.decDeg), ORB6_HIP_COORD_SANITY_TOLERANCE_ARCSEC,
  );
}

/** README.md#what-each-tier-decides (`orb6_hip`, `manifest_hip`). */
export function resolveViaOrb6(
  pairs: readonly DecomposedPair[], orb6ByPair: ReadonlyMap<PairRowKey, readonly Orb6Entry[]>,
  indices: IdentifierIndices, binder: StarBinder,
): { pairs: readonly DecomposedPair[]; refused: readonly HipRefusal[] } {
  const w = working(pairs);
  const refused: HipRefusal[] = [];
  for (const { pair, primary: c } of w.pairs) {
    const site = { pair, component: c.component };
    const candidates: number[] = [];
    for (const e of orb6ByPair.get(pairRowKey(pair.wdsId, pair.components)) ?? []) {
      if (e.hip === null || candidates.includes(e.hip)) continue;
      if (!orb6HipMatchesPairCoord(e.hip, pair, indices)) {
        if (!refused.some((r) => r.pair === pair && r.hip === e.hip)) refused.push({ gate: 'orb6_hip_off_coord', ...site, hip: e.hip });
        continue;
      }
      candidates.push(e.hip);
    }
    const tryRoute = (source: (hip: number) => string | undefined, via: 'orb6_hip' | 'manifest_hip') => candidates.some((hip) => {
      const gaia = source(hip);
      return gaia !== undefined && binder.bind(c, { gaia, via, hip }, site);
    });
    if (tryRoute((h) => indices.hipToGaia.get(h), 'orb6_hip')) continue;
    if (tryRoute((h) => indices.hipToManifestGaia.get(h), 'manifest_hip')) continue;
    candidates.some((hip) => binder.bind(c, { gaia: null, route: 'orb6_hip', hip }, site));
  }
  return { pairs: w.pairs, refused };
}

/** A SIMBAD cross-ID for a still-unbound component: its DR3 source binds as
 *  `simbad_xid`; a HIP with no source (α Cen's saturation gap) binds the HIP only. */
export function resolveViaSimbad(
  pairs: readonly DecomposedPair[], xids: ReadonlyMap<ComponentKey, SimbadWdsXid>, binder: StarBinder,
): readonly DecomposedPair[] {
  const w = working(pairs);
  for (const { pair, primary, secondary } of w.pairs) {
    for (const c of [primary, secondary]) {
      if (c.gaia !== null) continue;
      const xid = xids.get(componentKey(c.wdsId, c.component));
      if (xid === undefined) continue;
      binder.bind(c, { ...foundSource(xid.gaiaSourceId, 'simbad_xid'), hip: xid.hip }, { pair, component: c.component });
    }
  }
  return w.pairs;
}

/** CCDM's candidates are a system's few HIPs, so a window wider than the
 *  position tier's stays unambiguous. */
export const CCDM_POSITION_MATCH_TOLERANCE_ARCSEC = 10.0;

/** The candidate HIPs within the window of the target, nearest first. */
function ccdmCandidates(target: SkyPosition, candidates: readonly number[], indices: IdentifierIndices): number[] {
  const threshold = chordSqForTolerance(CCDM_POSITION_MATCH_TOLERANCE_ARCSEC);
  const at = unitVectorFromRaDec(target.raDeg, target.decDeg);
  return candidates
    .flatMap((hip) => {
      const cand = placedHipAt(hip, indices)?.direction ?? null;
      const d = cand === null ? Infinity : unitChordSq(cand, at);
      return d > threshold ? [] : [{ hip, d }];
    })
    .sort((a, b) => a.d - b.d)
    .map((x) => x.hip);
}

/** README.md#what-each-tier-decides (`ccdm_hip`). */
export function resolveViaCcdm(
  pairs: readonly DecomposedPair[], indices: IdentifierIndices, binder: StarBinder,
): readonly DecomposedPair[] {
  const w = working(pairs);
  if (indices.ccdmToHips.size === 0) return w.pairs;
  const sides = componentSides(pairs);
  const out = w.components;
  const index = pairsByDiscoverer(pairRows(pairs));
  const primaryHipByPair = new Map<WdsPair, number>();
  const offer = (i: number, c: Draft, hips: readonly number[]): number | null => {
    const site = { pair: sides[i].row, component: c.component };
    for (const hip of hips) {
      const gaia = indices.hipToGaia.get(hip) ?? indices.hipToManifestGaia.get(hip) ?? null;
      if (binder.bind(c, { ...foundSource(gaia, 'ccdm_hip'), hip }, site)) return hip;
    }
    return null;
  };

  for (const [i, c] of out.entries()) {
    if (c.gaia !== null || !c.isPrimary) continue;
    const pair = findOwningPair(c, index);
    if (pair === null || pair.precise === null) continue;
    const candidates = indices.ccdmToHips.get(pair.wdsId);
    if (!candidates || candidates.length === 0) continue;
    const carried = c.hip !== null && candidates.includes(c.hip.value) ? c.hip.value : null;
    const hip = offer(i, c, carried !== null ? [carried] : ccdmCandidates(pair.precise, candidates, indices));
    if (hip !== null) primaryHipByPair.set(pair, hip);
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
    const carried = c.hip !== null && narrowed.includes(c.hip.value) ? c.hip.value : null;
    offer(i, c, carried !== null ? [carried] : ccdmCandidates(predictSecondaryPosition(pair.precise, offset), narrowed, indices));
  }
  return w.pairs;
}

/** Each letter's star as its first row holding one of its own has it. */
function firstHeldStars(pairs: readonly DecomposedPair[]): ReadonlyMap<ComponentKey, Pick<ResolvedComponent, 'gaia' | 'hip'>> {
  const held = new Map<ComponentKey, Pick<ResolvedComponent, 'gaia' | 'hip'>>();
  for (const { component: c } of componentSides(pairs)) {
    const key = componentKey(c.wdsId, c.component);
    if (!held.has(key) && (ownValue(c.gaia) ?? ownValue(c.hip)) !== null) held.set(key, { gaia: c.gaia, hip: c.hip });
  }
  return held;
}

/** README.md#what-each-tier-decides (`position_pm`). Primaries bind first: a companion is looked for off its primary's own star. */
export function resolveViaPosition(
  pairs: readonly DecomposedPair[], stars: readonly ManifestStar[], indices: IdentifierIndices, binder: StarBinder, assignment: Pick<StarAssignment, 'starOf'>,
): readonly DecomposedPair[] {
  const w = working(pairs);
  const bindStar = (c: Draft, pair: WdsPair, { gaia, hip, placedBy }: ManifestStar): void => {
    binder.bind(c, { ...foundSource(gaia, VIA_OF_PLACED[placedBy]), hip }, { pair, component: c.component });
  };
  const grid = buildStarGrid(stars);
  const index = pairsByDiscoverer(pairRows(pairs));
  const matched = new Map<WdsPair, ManifestStar>();
  for (const { pair, primary } of w.pairs) {
    if (primary.gaia !== null) continue;
    const row = findOwningPair(primary, index);
    if (row === null || row.precise === null) continue;
    const star = nearestStar(row.precise, grid, stars);
    if (star === null) continue;
    matched.set(pair, stars[star]);
    bindStar(primary, pair, stars[star]);
  }

  const catalogue = { stars, grid, magnitudeShare: catalogueMagnitudes(stars) };
  const held = firstHeldStars(w.pairs);
  const starElsewhere = (wdsId: string, letter: string): Pick<ResolvedComponent, 'gaia' | 'hip'> | null => {
    const known = held.get(componentKey(wdsId, letter));
    const assigned = known === undefined ? assignment.starOf(wdsId, letter) : null;
    return known ?? (assigned === null ? null : { gaia: ownGaia(assigned.source, viaOfRank(assigned.rank)), hip: null });
  };
  const unbound = w.pairs.flatMap(({ pair, primary, secondary }) => {
    if (secondary.gaia !== null) return [];
    const star = primary.gaia !== null || primary.hip !== null ? primary : starElsewhere(pair.wdsId, primary.component);
    const position = star === null ? null : heldStarPosition(star, indices);
    const evidence = companionEvidence(
      pair, star === null || position === null ? null : { gaia: valueOf(star.gaia), hip: valueOf(star.hip), position, matched: matched.get(pair) ?? null }, catalogue,
    );
    return evidence === null ? [] : [{ secondary, evidence }];
  });
  const shareOf = cataloguedShares(unbound.map((u) => u.evidence));
  for (const { secondary, evidence } of unbound) {
    const star = companionStar(evidence, shareOf(evidence.pair), stars);
    if (star !== null) bindStar(secondary, evidence.pair, stars[star]);
  }
  return w.pairs;
}
