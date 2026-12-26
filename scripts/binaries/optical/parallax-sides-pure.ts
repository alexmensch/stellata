// Each side's parallax as Stage 5 may read it: distrusted Gaia fits, the system anchor, common footing. See README.md#distrusted-gaia-fits.

import { gaia5pUnreliable } from '../../catalog/distance/gaia-distrust';
import { onCommonFooting, type CalibratedGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import { resolveOwnParallax } from '../../catalog/distance/parallax/parallax-cascade';
import { lookupGlieseOwnRow } from '../../catalog/gliese-parse-pure';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { designationsOf, type MeasuredAstrometry } from '../astrometry/routes-pure';
import { measuredParallax, type Parallax } from '../astrometry/system-anchors-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import { ascending } from '../../../src/astro-core/order-pure';
import { valueOf, type ResolvedComponent } from '../resolve/components-pure';
import type { PairEvidence } from './evidence-pure';

export function gaiaFor(c: ResolvedComponent, indices: IdentifierIndices): CalibratedGaiaRow | null {
  return c.gaia === null ? null : indices.srcToAstrometry.get(c.gaia.value) ?? null;
}

/** Flagged by the catalogue's gate and not refit to an NSS centre of mass. */
export function gaiaFitDistrusted(row: GaiaAstrometryRow, indices: Pick<IdentifierIndices, 'srcToNss'>): boolean {
  return gaia5pUnreliable(row) && !indices.srcToNss.has(row.ref.row);
}

export function trustedGaiaFor(c: ResolvedComponent, indices: IdentifierIndices): CalibratedGaiaRow | null {
  const row = gaiaFor(c, indices);
  return row === null || gaiaFitDistrusted(row, indices) ? null : row;
}

function measuredOffDistrustedGaia(a: MeasuredAstrometry, c: ResolvedComponent, indices: IdentifierIndices): boolean {
  return a.parallaxVia === 'gaia_dr3_inversion' && trustedGaiaFor(c, indices) === null;
}

/** A side's Stage 3 parallax as the system anchor may carry it: one read off a distrusted Gaia fit yields to the star's HIP2 row, else to nothing. */
export function anchorParallax(a: MeasuredAstrometry, c: ResolvedComponent, indices: IdentifierIndices): Parallax | null {
  if (!measuredOffDistrustedGaia(a, c, indices)) return measuredParallax(a);
  const side = sideParallax(c, indices);
  return side.kind === 'measured' ? side.parallax : null;
}

/** The shared parallax order over a side's Gaia row, where one is given, and its own HIP2 row; V/70A's where it is the star's smallest error outright, so it never stands in for a distrusted Gaia fit. */
function directParallax(gaia: CalibratedGaiaRow | null, c: ResolvedComponent, indices: IdentifierIndices) {
  const hip2 = c.hip === null ? null : indices.hipToHip2.get(c.hip.value) ?? null;
  const { gl } = designationsOf(valueOf(c.gaia), valueOf(c.hip), indices.manifestDesignations);
  const best = resolveOwnParallax({ gaia: gaiaFor(c, indices), hip2, gliese: lookupGlieseOwnRow(indices.values.gliese, gl) });
  const res = best?.via === 'gliese_plx' ? best : resolveOwnParallax({ gaia, hip2, gliese: null });
  if (res === null) return null;
  return { parallax: { parallaxMas: res.value.mas, parallaxErrorMas: res.value.errMas }, gaia: res.via === 'gaia_dr3_inversion' ? gaia : null };
}

export function hip2Anchor(c: ResolvedComponent, indices: IdentifierIndices): Parallax | null {
  return directParallax(null, c, indices)?.parallax ?? null;
}

/** A fit the catalogue's gate flags and only an NSS solution excuses: its parallax is still the single-star one. */
export function excusedByNssOnly({ gaia }: MeasuredSide): boolean {
  return gaia !== null && gaia5pUnreliable(gaia);
}

export interface MeasuredSide {
  readonly kind: 'measured';
  readonly parallax: Parallax;
  /** The Gaia row, where it won the shared order. */
  readonly gaia: CalibratedGaiaRow | null;
}

/** A side's parallax as a rejection may read it: the shared order over a trusted Gaia fit and its HIP2 row; `distrusted` when only a distrusted fit measures it. */
export type SideParallax = MeasuredSide | { readonly kind: 'distrusted' | 'none' };

export function sideParallax(c: ResolvedComponent, indices: IdentifierIndices): SideParallax {
  const measured = directParallax(trustedGaiaFor(c, indices), c, indices);
  if (measured !== null) return { kind: 'measured', ...measured };
  const gaia = gaiaFor(c, indices);
  return { kind: gaia !== null && gaia.parallaxMas !== null && gaia.parallaxMas > 0.0 ? 'distrusted' : 'none' };
}

/** README.md#comparing-two-gaia-rows: two Gaia sides on their common calibration footing, any other pairing as given. */
export function compared(own: Parallax, ownGaia: CalibratedGaiaRow | null, other: Parallax, otherGaia: CalibratedGaiaRow | null): readonly [Parallax, Parallax] {
  return (ownGaia !== null && otherGaia !== null ? onCommonFooting(ownGaia, otherGaia) : null) ?? [own, other];
}

/** The parallax that best states the pair's distance: its better trusted side's, else the system anchor's, else the first positive one either side's own row prints. */
export function distanceParallaxMas({ pair: { primary, secondary }, systemParallax, indices }: PairEvidence): number | null {
  const sides = [primary, secondary];
  const [best] = sides.map((c) => sideParallax(c, indices))
    .flatMap((side) => (side.kind === 'measured' && side.parallax.parallaxMas > 0.0 ? [side.parallax] : []))
    .sort((a, b) => ascending(a.parallaxErrorMas ?? Infinity, b.parallaxErrorMas ?? Infinity));
  if (best !== undefined) return best.parallaxMas;
  if (systemParallax !== null && systemParallax.parallaxMas > 0.0) return systemParallax.parallaxMas;
  const printed = [
    ...sides.map((c) => gaiaFor(c, indices)?.parallaxMas ?? null),
    ...sides.map((c) => (c.hip === null ? null : indices.hipToHip2.get(c.hip.value)?.plxMas ?? null)),
  ];
  return printed.find((mas) => mas !== null && mas > 0.0) ?? null;
}
