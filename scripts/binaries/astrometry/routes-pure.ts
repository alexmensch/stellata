// Stage 3's per-component astrometry through the catalogue's cascades, keyed by DecomposedPair. See README.md.

import { closestCompanionBySource } from '../../catalog/distance/closest-companion-pure';
import { resolveDirection, type DirectionVia } from '../../catalog/distance/direction-cascade';
import { resolveParallax, type ParallaxRefusal, type ParallaxTier } from '../../catalog/distance/parallax/parallax-cascade';
import { isGaiaCatalogueBibcode } from '../../catalog/distance/gaia-distrust';
import { positionOnMotion, resolveProperMotion } from '../../catalog/distance/space-motion';
import { heldWhereMeasured, positionAt, type MeasuredPosition } from '../../catalog/measured-position/measured-position-pure';
import { lookupCns5Astrometry } from '../../catalog/classic-ids/classic-ids-parse';
import { lookupGlieseOwnRow } from '../../catalog/gliese-parse-pure';
import { lookupSimbadValues } from '../../catalog/simbad/simbad-values-parse';
import type { IdentifierIndices } from '../load/indices-pure';
import type { ManifestDesignations } from '../load/manifest-stars-pure';
import { ASTROMETRY_VIA, type AstrometryVia } from '../multiples-record-pure';
import {
  componentsOf, findOwningPair, pairRows, pairsByDiscoverer, valueOf, type DecomposedPair, type ResolvedComponent,
} from '../resolve/components-pure';
import type { StatedProperMotion, UnitVector } from '../../../src/astro-core/equatorial-basis';
import { CATALOG_SCENE_EPOCH } from '../../../src/catalog-format/record/catalog-pure';
import { sourceRowRefText, type AnySourceRowRef } from '../../util/sources/row-ref-pure';

/** The position sources Stage 3 tags: every `astrometry_via` but Stage 6's `system_inherited`. */
export type RoutedVia = Exclude<AstrometryVia, 'system_inherited'>;
export const ROUTED_VIA: readonly RoutedVia[] = ASTROMETRY_VIA.filter((v): v is RoutedVia => v !== 'system_inherited');

/** The parallax sources of one component: the catalogue's own-star tiers. */
export const PARALLAX_VIA = [
  'gaia_dr3_inversion', 'hip2_parallax', 'gliese_plx', 'cns5_plx', 'simbad_plx', 'gliese_photometric_plx',
] as const satisfies readonly ParallaxTier[];
export type ParallaxVia = (typeof PARALLAX_VIA)[number];

export interface MeasuredAstrometry {
  readonly astrometryVia: Exclude<RoutedVia, 'unresolved'>;
  /** Where its source measured it, on the motion the star ships with. */
  readonly position: MeasuredPosition;
  /** Null exactly when `parallaxVia` is; else positive. */
  readonly parallaxMas: number | null;
  readonly parallaxErrorMas: number | null;
  readonly parallaxVia: ParallaxVia | null;
  /** The row the parallax is read off. */
  readonly parallaxFrom: AnySourceRowRef | null;
  readonly parallaxRefusals: readonly ParallaxRefusal[];
  /** The rows the values are read off. */
  readonly from: readonly [AnySourceRowRef, ...AnySourceRowRef[]];
}

export type ComponentAstrometry = MeasuredAstrometry | { readonly astrometryVia: 'unresolved' };

export const UNRESOLVED_ASTROMETRY: ComponentAstrometry = Object.freeze({ astrometryVia: 'unresolved' });

export interface PairAstrometry {
  readonly primary: ComponentAstrometry;
  readonly secondary: ComponentAstrometry;
}

const VIA_OF_DIRECTION: Record<Exclude<DirectionVia, 'curated'>, Exclude<RoutedVia, 'unresolved'>> = {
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

  const pm = resolveProperMotion(place.value, keys, gaia, simbad, indices.values);
  const measured = parallax.via === 'none' ? null : parallax;
  const [first, ...others] = place.evidence;
  return Object.freeze<MeasuredAstrometry>({
    astrometryVia: VIA_OF_DIRECTION[place.via], position: positionOnMotion(place.value.position, pm),
    parallaxMas: measured?.value.mas ?? null, parallaxErrorMas: measured?.value.errMas ?? null, parallaxVia: measured?.via ?? null,
    parallaxFrom: measured?.evidence[0] ?? null,
    parallaxRefusals: parallax.refusals,
    from: distinctRefs(first, [...others, ...(measured?.evidence ?? []), ...(pm.rescue === null || pm.rescue.via === 'none' ? [] : pm.rescue.evidence)]),
  });
}

export function statedMotion({ position: { motion } }: MeasuredAstrometry): StatedProperMotion | null {
  return motion === null ? null : { pmraMasyr: motion.pmRaMasyr, pmdecMasyr: motion.pmDecMasyr };
}

/** Where a measured component stands at the scene epoch. */
export function sceneDirection({ position }: MeasuredAstrometry): UnitVector {
  return heldWhereMeasured(positionAt(position, CATALOG_SCENE_EPOCH)).direction;
}

/** Each source's closest companion, over the pair row each component's `findOwningPair` reads. */
export function minRhoPerSource(pairs: readonly DecomposedPair[]): ReadonlyMap<string, number> {
  const index = pairsByDiscoverer(pairRows(pairs));
  return closestCompanionBySource(componentsOf(pairs).map((c) => ({
    gaiaSourceId: valueOf(c.gaia), sepArcsec: c.gaia === null ? null : findOwningPair(c, index)?.rhoLast ?? null,
  })));
}

/** The cascade for every component. */
export function routePairs(
  pairs: readonly DecomposedPair[], indices: IdentifierIndices, closestCompanion: ReadonlyMap<string, number> = minRhoPerSource(pairs),
): ReadonlyMap<DecomposedPair, PairAstrometry> {
  const route = (c: ResolvedComponent): ComponentAstrometry =>
    routeAstrometry(c, c.gaia === null ? null : closestCompanion.get(c.gaia.value) ?? null, indices);
  return new Map(pairs.map((p) => [p, { primary: route(p.primary), secondary: route(p.secondary) }]));
}
