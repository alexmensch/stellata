// The Gaia DR3 broadband bundle and the validity gate every published
// relation over it shares. See ../README.md#the-published-relations.

/** The three Gaia DR3 broadband magnitudes a published relation reads.
 *  Structurally satisfied by `GaiaAstrometryRow`. */
export interface GaiaPhotometry {
  gMag: number | null;
  bpMag: number | null;
  rpMag: number | null;
}

/** Gaia's CCD response saturates on the brightest sources, so `phot_g_mean_mag`
 *  below this bound is systematically unreliable and the printed tier takes
 *  over regardless of colour. Calibrated against the printed-vs-transformed
 *  |ΔV| distribution — see README.md#where-the-validity-bound-comes-from. */
export const GAIA_PHOTOMETRY_SATURATION_G = 4.0;

/** Gaia DR3 documentation, Carrasco 2022 (/data/papers/index.md#gaiadr3doc) Table 5.10 note (k): past this colour a relation holds for
 *  M giants only, and no-Apsis rows do not say which they are. */
export const GIANT_ONLY_BP_RP = 1.75;

/** The three bands as plain numbers, and their BP−RP. */
export interface CalibratedPhotometry {
  readonly gMag: number;
  readonly bpMag: number;
  readonly rpMag: number;
  readonly bpMinusRp: number;
}

/** The bands as plain numbers, for a row whose photometry sits in the regime
 *  the published relations were calibrated on — every band present and finite,
 *  and G above the saturation bound. Null otherwise; each relation applies its
 *  own colour range on top. */
export function calibratedPhotometry(
  photometry: GaiaPhotometry | null,
): CalibratedPhotometry | null {
  if (!photometry) return null;
  const { gMag, bpMag, rpMag } = photometry;
  if (gMag === null || bpMag === null || rpMag === null) return null;
  if (!Number.isFinite(gMag) || !Number.isFinite(bpMag) || !Number.isFinite(rpMag)) {
    return null;
  }
  if (gMag < GAIA_PHOTOMETRY_SATURATION_G) return null;
  return { gMag, bpMag, rpMag, bpMinusRp: bpMag - rpMag };
}

/** Why a relation does not apply to a row's photometry: it fails
 *  `calibratedPhotometry`, or its colour sits outside the relation's range. */
export type PhotometryRefusal = 'uncalibrated' | 'colour_out_of_range';

/** A relation's answer for one row: its value, or the gate that refused it. */
export type GatedValue =
  | { kind: 'value'; value: number }
  | { kind: 'refused'; reason: PhotometryRefusal };

/** Evaluate a coefficient list in ascending powers of `x` (Horner). */
export function polynomial(coeffs: readonly number[], x: number): number {
  let acc = 0;
  for (let i = coeffs.length - 1; i >= 0; i--) acc = acc * x + coeffs[i];
  return acc;
}
