// Each side's parallax as Stage 5 may read it: distrusted Gaia fits, the system anchor, common footing. See README.md#distrusted-gaia-fits.

import { gaia5pUnreliable } from '../../catalog/distance/gaia-distrust';
import { onCommonFooting, type CalibratedGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import { resolveOwnParallax } from '../../catalog/distance/parallax/parallax-cascade';
import { lookupGlieseOwnRow } from '../../catalog/gliese-parse-pure';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { designationsOf } from '../astrometry/routes-pure';
import type { Parallax } from '../astrometry/parallax-pure';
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

/** A side's best parallax of its own, a distrusted Gaia fit's included; null where nothing measures one. */
export function bestParallax(c: ResolvedComponent, indices: IdentifierIndices): Omit<MeasuredSide, 'kind'> | null {
  return directParallax(gaiaFor(c, indices), c, indices);
}

/** README.md#comparing-two-gaia-rows: two Gaia sides on their common calibration footing, any other pairing as given. */
export function compared(own: Parallax, ownGaia: CalibratedGaiaRow | null, other: Parallax, otherGaia: CalibratedGaiaRow | null): readonly [Parallax, Parallax] {
  return (ownGaia !== null && otherGaia !== null ? onCommonFooting(ownGaia, otherGaia) : null) ?? [own, other];
}

const positive = (p: Parallax | null | undefined): p is Parallax => p != null && p.parallaxMas > 0.0;

function smallestError(parallaxes: readonly (Parallax | null)[]): Parallax | undefined {
  return parallaxes.filter(positive).sort((a, b) => ascending(a.parallaxErrorMas ?? Infinity, b.parallaxErrorMas ?? Infinity))[0];
}

/** The parallax that best states the pair's distance: its better trusted side's, else the one its system places it at, else its better side's with distrusted fits let in. */
export function distanceParallaxMas({ pair: { primary, secondary }, systemParallax, indices }: PairEvidence): number | null {
  const sides = [primary, secondary];
  const trusted = sides.map((c) => sideParallax(c, indices)).map((side) => (side.kind === 'measured' ? side.parallax : null));
  const best = smallestError(trusted) ?? [systemParallax].find(positive)
    ?? smallestError(sides.map((c) => bestParallax(c, indices)?.parallax ?? null));
  return best?.parallaxMas ?? null;
}
