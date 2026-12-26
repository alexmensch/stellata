// The Gaia DR3 parallax-error inflation f(G) of El-Badry 2021 (/data/papers/index.md#elbadry2021), eq. 16, its range a state. See README.md.

import { GAIA_RUWE_UNRELIABLE_THRESHOLD } from '../gaia-distrust';

export const ERROR_INFLATION_NOT_APPLIED = ['no-g-magnitude', 'g-magnitude-out-of-range'] as const;
export type ErrorInflationNotApplied = (typeof ERROR_INFLATION_NOT_APPLIED)[number];

export type ErrorInflation =
  | { readonly kind: 'applied'; readonly factor: number }
  | { readonly kind: 'not-applied'; readonly reason: ErrorInflationNotApplied };

/** Open: "7 < G < 21", Sect. 5.4. */
export const ERROR_INFLATION_G_RANGE = { min: 7, max: 21 } as const;

const A = 0.21;
const G0 = 12.65;
const B = 0.9;
const P0 = 1.141;
const P1 = 0.004;
const P2 = -0.00062;

/** Eq. 16 as published: below 1 past G ≈ 18.6. */
export function elBadryF(g: number): number {
  return A * Math.exp(-((g - G0) ** 2) / B ** 2) + P0 + P1 * g + P2 * g ** 2;
}

/** Floored at 1, departing from eq. 16 (0.95 at G 21) so a published error never shrinks: README.md#the-error-inflation. */
export function elBadryInflation(gMag: number | null): ErrorInflation {
  if (gMag === null) return { kind: 'not-applied', reason: 'no-g-magnitude' };
  if (!(gMag > ERROR_INFLATION_G_RANGE.min && gMag < ERROR_INFLATION_G_RANGE.max)) {
    return { kind: 'not-applied', reason: 'g-magnitude-out-of-range' };
  }
  return { kind: 'applied', factor: Math.max(1, elBadryF(gMag)) };
}

/** The fit's sample: "θ > 5 arcsec and ruwe < 1.4 for both components", Sect. 5.4. */
export const EL_BADRY_FIT_MIN_SEPARATION_ARCSEC = 5;

/** Whether a source meets the fit's sample cuts; where it does not, f(G) is a lower limit on its inflation. */
export function elBadryFitSample(ruwe: number | null, minRhoArcsec: number | null): boolean {
  const wellFitted = ruwe !== null && ruwe < GAIA_RUWE_UNRELIABLE_THRESHOLD;
  return wellFitted && (minRhoArcsec === null || minRhoArcsec > EL_BADRY_FIT_MIN_SEPARATION_ARCSEC);
}
