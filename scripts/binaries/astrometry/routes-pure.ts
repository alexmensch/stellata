// Stage 3's per-component astrometry through the catalogue's cascades, and the AT-HYG position fallback, keyed by DecomposedPair. See README.md.

import { closestCompanionBySource } from '../../catalog/distance/closest-companion-pure';
import { resolveDirection, type DirectionVia } from '../../catalog/distance/direction-cascade';
import { resolveParallax, type ParallaxRefusal, type ParallaxTier } from '../../catalog/distance/parallax/parallax-cascade';
import { isGaiaCatalogueBibcode } from '../../catalog/distance/gaia-distrust';
import { resolvePmRescue } from '../../catalog/distance/pm-rescue/pm-rescue';
import { lookupCns5Astrometry } from '../../catalog/classic-ids/classic-ids-parse';
import { glieseProperMotion } from '../../catalog/gliese-astrometry-pure';
import { lookupGlieseOwnRow } from '../../catalog/gliese-parse-pure';
import { lookupSimbadValues } from '../../catalog/simbad/simbad-values-parse';
import type { AthygRow } from '../load/athyg-pure';
import { sourceForHip, type IdentifierIndices } from '../load/indices-pure';
import type { ManifestDesignations } from '../load/manifest-stars-pure';
import { ASTROMETRY_VIA, OWN, type AstrometryVia } from '../multiples-record-pure';
import { pairPositionMatches, type MatchStar, type SiblingClaimedMatch } from '../resolve/position-match-pure';
import {
  componentsOf, findOwningPair, ownGaia, pairRows, pairsByDiscoverer, valueOf, type DecomposedPair, type ResolvedComponent,
} from '../resolve/components-pure';
import { ATHYG_REFERENCE_EPOCH, WDS_PRECISE_COORD_EPOCH } from '../sky-geometry-pure';
import { directionAtEpoch, unitVectorFromRaDec, type UnitVector } from '../../../src/astro-core/equatorial-basis';
import { CATALOG_SCENE_EPOCH } from '../../../src/catalog-format/record/catalog-pure';
import { sourceRowRefText, type AnySourceRowRef } from '../../util/sources/row-ref-pure';

/** The position sources Stage 3 tags: every `astrometry_via` but Stage 6's `system_inherited`. */
export type RoutedVia = Exclude<AstrometryVia, 'system_inherited'>;
export const ROUTED_VIA: readonly RoutedVia[] = ASTROMETRY_VIA.filter((v): v is RoutedVia => v !== 'system_inherited');

/** The parallax sources of one component: the catalogue's own-star tiers, then the binaries-only AT-HYG distance.
 *  README.md#the-binaries-only-steps */
export const PARALLAX_VIA = [
  'gaia_dr3_inversion', 'hip2_parallax', 'gliese_plx', 'cns5_plx', 'simbad_plx', 'gliese_photometric_plx', 'athyg_distance',
] as const satisfies readonly (ParallaxTier | 'athyg_distance')[];
export type ParallaxVia = (typeof PARALLAX_VIA)[number];

export interface MeasuredAstrometry {
  readonly astrometryVia: Exclude<RoutedVia, 'unresolved'>;
  readonly raDeg: number;
  readonly decDeg: number;
  /** Null exactly when `parallaxVia` is; else positive. */
  readonly parallaxMas: number | null;
  readonly parallaxErrorMas: number | null;
  readonly parallaxVia: ParallaxVia | null;
  /** The row the parallax is read off. */
  readonly parallaxFrom: AnySourceRowRef | null;
  readonly parallaxRefusals: readonly ParallaxRefusal[];
  readonly pmraMasyr: number | null;
  readonly pmdecMasyr: number | null;
  /** The position's own epoch; Stage 6 advances it to the scene epoch. */
  readonly refEpoch: number;
  /** `position_match`: read off the star an AT-HYG match names, not one the component's own identifiers do. */
  readonly identifiedBy: 'own_identifiers' | 'position_match';
  /** The rows the values are read off. */
  readonly from: readonly [AnySourceRowRef, ...AnySourceRowRef[]];
}

export type ComponentAstrometry = MeasuredAstrometry | { readonly astrometryVia: 'unresolved' };

export const UNRESOLVED_ASTROMETRY: ComponentAstrometry = Object.freeze({ astrometryVia: 'unresolved' });

export interface PairAstrometry {
  readonly primary: ComponentAstrometry;
  readonly secondary: ComponentAstrometry;
}

const VIA_OF_DIRECTION: Record<Exclude<DirectionVia, 'curated'>, Exclude<RoutedVia, 'unresolved' | 'athyg_position'>> = {
  gaia_5p: 'gaia_5p',
  gaia_2p: 'gaia_2p',
  gaia_nss_systemic: 'gaia_nss_systemic',
  hip2_saturated: 'hip2_long_baseline',
  hip2_pm_discrepant: 'hip2_long_baseline',
  tycho2: 'tycho2',
  cns5: 'cns5',
  simbad: 'simbad',
};

/** What a route reads of a component: a pair side, or a standalone row's own identifiers. */
export type RoutedIdentifiers = Pick<ResolvedComponent, 'gaia' | 'hip'>;

export function componentHip(c: RoutedIdentifiers, indices: Pick<IdentifierIndices, 'srcToHip'>): number | null {
  return valueOf(c.hip) ?? (c.gaia === null ? null : indices.srcToHip.get(c.gaia.value) ?? null);
}

/** The record its Gaia source binds, else the one its HIP names. */
export function designationsOf(sourceId: string | null, hip: number | null, d: ManifestDesignations) {
  return (sourceId === null ? undefined : d.bySource.get(sourceId))
    ?? (hip === null ? undefined : d.byHip.get(hip))
    ?? { tyc: null, gl: null };
}

function distinctRefs(first: AnySourceRowRef, rest: readonly AnySourceRowRef[]): [AnySourceRowRef, ...AnySourceRowRef[]] {
  const seen = new Map(rest.map((r) => [sourceRowRefText(r), r]));
  seen.delete(sourceRowRefText(first));
  return [first, ...seen.values()];
}

/** README.md#what-each-route-decides */
export function routeAstrometry(c: RoutedIdentifiers, closestCompanionArcsec: number | null, indices: IdentifierIndices): ComponentAstrometry {
  const sourceId = valueOf(c.gaia);
  const hip = componentHip(c, indices);
  const { directions, gliese, simbadValues } = indices.values;
  const keys = { sourceId, hip, ...designationsOf(sourceId, hip, indices.manifestDesignations) };
  const excluded = sourceId !== null && indices.excludedSources.has(sourceId);
  const cited = <T extends { readonly bibcode: string }>(v: T | null | undefined): T | null =>
    (v === null || v === undefined || (excluded && isGaiaCatalogueBibcode(v.bibcode)) ? null : v);
  const simbad = lookupSimbadValues(simbadValues, keys);
  const simbadPlace = simbad?.astrometry ?? null;
  const place = resolveDirection({
    ...keys, gl: excluded ? null : keys.gl, closestCompanionArcsec, curated: null,
    simbad: simbadPlace === null || (excluded && isGaiaCatalogueBibcode(simbadPlace.cooBibcode)) ? null : { ...simbadPlace, pm: cited(simbadPlace.pm) },
  }, directions);
  if (place.via === 'none' || place.via === 'curated') return UNRESOLVED_ASTROMETRY;

  const gaia = sourceId === null ? null : directions.gaiaAstrometry.get(sourceId) ?? null;
  const cns5 = lookupCns5Astrometry(directions.cns5, keys.gl);
  const v70a = lookupGlieseOwnRow(gliese, keys.gl);
  const parallax = resolveParallax({
    gaia, hip2: hip === null ? null : directions.hip2.get(hip) ?? null, cns5: cited(cns5?.parallax), gliese: v70a,
    simbad: cited(simbad?.parallax), pairMember: null, curated: null,
  });
  if (parallax.via === 'pair_member_parallax' || parallax.via === 'curated') {
    throw new Error(`Stage 3 parallax: ${parallax.via} answered without being offered`);
  }

  const { srcPmraMasyr, srcPmdecMasyr } = place.value;
  const rescue = srcPmraMasyr !== null && srcPmdecMasyr !== null ? null : resolvePmRescue({
    tycho2: keys.tyc === null ? null : directions.tycho2.get(keys.tyc) ?? null,
    cns5: cited(cns5?.pm), gliese: glieseProperMotion(v70a), simbad: cited(simbadPlace?.pm), gaia,
  });
  const rescued = rescue === null || rescue.via === 'none' ? null : rescue;
  const measured = parallax.via === 'none' ? null : parallax;
  const [first, ...others] = place.evidence;
  return Object.freeze<MeasuredAstrometry>({
    astrometryVia: VIA_OF_DIRECTION[place.via], raDeg: place.value.srcRaDeg, decDeg: place.value.srcDecDeg, refEpoch: place.value.srcEpoch,
    parallaxMas: measured?.value.mas ?? null, parallaxErrorMas: measured?.value.errMas ?? null, parallaxVia: measured?.via ?? null,
    parallaxFrom: measured?.evidence[0] ?? null,
    parallaxRefusals: parallax.refusals, identifiedBy: 'own_identifiers',
    pmraMasyr: rescued?.value.pmRaMasyr ?? srcPmraMasyr, pmdecMasyr: rescued?.value.pmDecMasyr ?? srcPmdecMasyr,
    from: distinctRefs(first, [...others, ...(measured?.evidence ?? []), ...(rescued?.evidence ?? [])]),
  });
}

/** Where a measured component stands at the scene epoch. */
export function sceneDirection(a: MeasuredAstrometry): UnitVector {
  return directionAtEpoch(
    { raDeg: a.raDeg, decDeg: a.decDeg }, { pmRaMasyr: a.pmraMasyr, pmDecMasyr: a.pmdecMasyr }, a.refEpoch, CATALOG_SCENE_EPOCH,
  );
}

export function athygDirectionAtEpoch(row: AthygRow, targetEpoch: number): UnitVector {
  return directionAtEpoch(
    { raDeg: row.raDeg, decDeg: row.decDeg },
    { pmRaMasyr: row.pmRaMasyr, pmDecMasyr: row.pmDecMasyr },
    ATHYG_REFERENCE_EPOCH, targetEpoch,
  );
}

/** README.md#the-at-hyg-position-fallback: propagated to the WDS epoch, then as stored. */
export function athygMatchStars(athyg: readonly AthygRow[]): readonly MatchStar[] {
  return athyg.map((row) => ({
    raDeg: row.raDeg, decDeg: row.decDeg, hip: row.hip,
    readings: [athygDirectionAtEpoch(row, WDS_PRECISE_COORD_EPOCH), unitVectorFromRaDec(row.raDeg, row.decDeg)],
  }));
}

/** The star an AT-HYG row names by its own Gaia source or HIP (whose source the manifest or Gaia's cross-walk gives), through the shared orders: what they refuse, AT-HYG's copy may not hand back. */
function routeAthygStar(row: AthygRow, separationOf: (sourceId: string | null) => number | null, indices: IdentifierIndices): ComponentAstrometry {
  const sourceId = row.gaia ?? (row.hip === null ? null : sourceForHip(row.hip, indices));
  const named = routeAstrometry({
    gaia: sourceId === null ? null : ownGaia(sourceId, 'position_pm'), hip: row.hip === null ? null : { value: row.hip, origin: OWN },
  }, separationOf(sourceId), indices);
  return named.astrometryVia === 'unresolved' ? named : Object.freeze({ ...named, from: distinctRefs(named.from[0], [...named.from.slice(1), row.ref]) });
}

/** Null for a row with no positive distance: it carries no parallax. */
export function fromAthygPosition(row: AthygRow): MeasuredAstrometry | null {
  if (row.distPc <= 0) return null;
  return Object.freeze<MeasuredAstrometry>({
    astrometryVia: 'athyg_position', raDeg: row.raDeg, decDeg: row.decDeg, parallaxMas: 1000 / row.distPc, parallaxErrorMas: null,
    parallaxVia: 'athyg_distance', parallaxFrom: row.ref, parallaxRefusals: [], identifiedBy: 'position_match',
    pmraMasyr: row.pmRaMasyr, pmdecMasyr: row.pmDecMasyr, refEpoch: ATHYG_REFERENCE_EPOCH, from: [row.ref],
  });
}

/** Each source's closest companion, over the pair row each component's `findOwningPair` reads. */
export function minRhoPerSource(pairs: readonly DecomposedPair[]): ReadonlyMap<string, number> {
  const index = pairsByDiscoverer(pairRows(pairs));
  return closestCompanionBySource(componentsOf(pairs).map((c) => ({
    gaiaSourceId: valueOf(c.gaia), sepArcsec: c.gaia === null ? null : findOwningPair(c, index)?.rhoLast ?? null,
  })));
}

export interface RoutedPairs {
  /** Stage 2's pairs, each component carrying the AT-HYG row the fallback matched when it had none. */
  readonly pairs: readonly DecomposedPair[];
  readonly astrometry: ReadonlyMap<DecomposedPair, PairAstrometry>;
  /** AT-HYG fallback matches the sibling-identity guard refused. */
  readonly siblingClaimed: readonly SiblingClaimedComponent[];
}

/** A returned pair's component whose matched AT-HYG row another letter of its system binds by `hip`. */
export interface SiblingClaimedComponent {
  readonly component: ResolvedComponent;
  readonly hip: number;
}

/** The cascade for every component, then the AT-HYG position fallback over
 *  those it left unresolved, with blend inheritance. */
export function routePairs(
  pairs: readonly DecomposedPair[], indices: IdentifierIndices, athyg: readonly AthygRow[],
  closestCompanion: ReadonlyMap<string, number> = minRhoPerSource(pairs),
): RoutedPairs {
  const components = componentsOf(pairs);
  const separationOf = (sourceId: string | null): number | null => (sourceId === null ? null : closestCompanion.get(sourceId) ?? null);
  const routed = components.map((c) => routeAstrometry(c, separationOf(valueOf(c.gaia)), indices));
  const athygRows = components.map((c) => c.athyg);
  const fallback = pairPositionMatches(pairs, athygMatchStars(athyg), {
    skip: (i) => routed[i].astrometryVia !== 'unresolved', guardSiblingHips: true,
  });
  for (const { componentIdx: i, starIdx, origin } of fallback.matches) {
    const row = athyg[starIdx];
    const partner = routed[i ^ 1];
    const named = origin !== OWN && partner.astrometryVia !== 'unresolved' ? partner : routeAthygStar(row, separationOf, indices);
    const found = named.astrometryVia === 'unresolved' ? fromAthygPosition(row) : named;
    if (found === null) continue;
    routed[i] = Object.freeze<MeasuredAstrometry>({ ...found, identifiedBy: 'position_match' });
    athygRows[i] ??= { value: row, origin };
  }

  const astrometry = new Map<DecomposedPair, PairAstrometry>();
  const out = pairs.map((p, k): DecomposedPair => {
    const withRow = (c: ResolvedComponent, i: number): ResolvedComponent =>
      athygRows[i] === c.athyg ? c : { ...c, athyg: athygRows[i] };
    const next = { ...p, primary: withRow(p.primary, 2 * k), secondary: withRow(p.secondary, 2 * k + 1) };
    astrometry.set(next, { primary: routed[2 * k], secondary: routed[2 * k + 1] });
    return next;
  });
  const outComponents = componentsOf(out);
  const siblingClaimed = fallback.siblingClaimed.map((s: SiblingClaimedMatch) => ({ component: outComponents[s.componentIdx], hip: s.hip }));
  return { pairs: out, astrometry, siblingClaimed };
}
