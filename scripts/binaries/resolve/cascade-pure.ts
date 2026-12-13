// The Stage 2 cascade's routes: ORB6 HIP, manifest HIP, SIMBAD cross-ID, CCDM sibling, manifest position, each proposing through the star-to-letter assignment. See README.md.

import {
  directionAtEpoch, unitVectorFromRaDec, type SkyPosition, type UnitVector,
} from '../../../src/astro-core/equatorial-basis';
import { componentKey, pairRowKey, type ComponentKey, type PairRowKey } from '../component-tokens-pure';
import { HIP2_REF_EPOCH } from '../../catalog/distance/direction-cascade';
import type { IdentifierIndices } from '../load/indices-pure';
import type { ManifestStar } from '../load/manifest-stars-pure';
import type { SimbadWdsXid } from '../load/simbad-pure';
import { measuredOffset, type Orb6Entry, type WdsPair } from '../../wds/wds-pure';
import {
  WDS_PRECISE_COORD_EPOCH, chordSqForTolerance, directionsWithin, predictSecondaryPosition, unitChordSq,
} from '../sky-geometry-pure';
import { pairPositionMatches } from './position-match-pure';
import {
  componentSides, findOwningPair, pairRows, pairsByDiscoverer, working,
  type DecomposedPair, type Draft, type HipRefusal,
} from './components-pure';
import type { StarBinder } from './star-value-pure';
import { groupBy } from '../../util/map-buckets-pure';

export function groupOrb6ByPair(orb6: readonly Orb6Entry[]): ReadonlyMap<PairRowKey, readonly Orb6Entry[]> {
  return groupBy(orb6, (e) => pairRowKey(e.wdsId, e.components));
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

/** README.md#what-each-tier-decides (`orb6_hip`, `manifest_hip`). */
export function resolveViaOrb6(
  pairs: readonly DecomposedPair[], orb6ByPair: ReadonlyMap<PairRowKey, readonly Orb6Entry[]>,
  indices: IdentifierIndices, binder: StarBinder,
): { pairs: readonly DecomposedPair[]; refused: readonly HipRefusal[] } {
  const w = working(pairs);
  const refused: HipRefusal[] = [];
  for (const { pair, primary: c } of w.pairs) {
    const site = { pair, component: c.component };
    const candidates: { hip: number; hd: number | null }[] = [];
    for (const e of orb6ByPair.get(pairRowKey(pair.wdsId, pair.components)) ?? []) {
      if (e.hip === null || candidates.some((k) => k.hip === e.hip)) continue;
      if (!orb6HipMatchesPairCoord(e.hip, pair, indices)) {
        if (!refused.some((r) => r.pair === pair && r.hip === e.hip)) refused.push({ gate: 'orb6_hip_off_coord', ...site, hip: e.hip });
        continue;
      }
      candidates.push({ hip: e.hip, hd: e.hd });
    }
    const tryRoute = (source: (hip: number) => string | undefined, via: 'orb6_hip' | 'manifest_hip') => candidates.some(({ hip, hd }) => {
      const gaia = source(hip);
      return gaia !== undefined && binder.bind(c, { gaia, via, hip, hd }, site);
    });
    if (tryRoute((h) => indices.hipToGaia.get(h), 'orb6_hip')) continue;
    if (tryRoute((h) => indices.hipToManifestGaia.get(h), 'manifest_hip')) continue;
    candidates.some(({ hip, hd }) => binder.bind(c, { gaia: null, via: 'orb6_hip', hip, hd }, site));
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
      binder.bind(c, { gaia: xid.gaiaSourceId, via: 'simbad_xid', hip: xid.hip }, { pair, component: c.component });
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
      const cand = hipDirection(hip, indices);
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
      if (binder.bind(c, { gaia, via: 'ccdm_hip', hip }, site)) return hip;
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

/** Each own match binds the matched manifest star's source and HIP, through the assignment. */
export function resolveViaPosition(
  pairs: readonly DecomposedPair[], stars: readonly ManifestStar[], binder: StarBinder,
): readonly DecomposedPair[] {
  const { matches } = pairPositionMatches(pairs, stars, { skip: (_i, c) => c.gaia !== null, guardSiblingHips: false });
  const sides = componentSides(pairs);
  const w = working(pairs);
  const out = w.components;
  for (const m of matches) {
    if (m.origin.kind !== 'own') continue;
    const c = out[m.componentIdx];
    const star = stars[m.starIdx];
    binder.bind(
      c, { gaia: star.gaia, via: star.hasPm ? 'position_pm' : 'position_nopm', hip: star.hip },
      { pair: sides[m.componentIdx].row, component: c.component },
    );
  }
  return w.pairs;
}
