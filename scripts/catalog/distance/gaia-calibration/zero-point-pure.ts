// The Gaia DR3 parallax zero-point Z5 / Z6 of Lindegren 2021 (/data/papers/index.md#lindegren2021), its validity range a state. See README.md.

import type { GaiaFittedSolution } from '../../sources/gaia-astrometry-source';

export const ZERO_POINT_NOT_APPLIED = ['no-g-magnitude', 'g-magnitude-out-of-range', 'colour-out-of-range'] as const;
export type ZeroPointNotApplied = (typeof ZERO_POINT_NOT_APPLIED)[number];

export type ZeroPoint =
  | { readonly kind: 'applied'; readonly zeroPointMas: number }
  | { readonly kind: 'not-applied'; readonly reason: ZeroPointNotApplied };

interface OpenRange {
  readonly min: number;
  readonly max: number;
}

/** Open intervals, the bounds of the authors' zpt.py (Lindegren 2021, /data/papers/index.md#lindegren2021). */
export const ZERO_POINT_G_RANGE: OpenRange = { min: 6, max: 21 };
export const ZERO_POINT_NU_EFF_RANGE: OpenRange = { min: 1.1, max: 1.9 };
export const ZERO_POINT_PSEUDOCOLOUR_RANGE: OpenRange = { min: 1.24, max: 1.72 };

const inOpen = (x: number, r: OpenRange): boolean => x > r.min && x < r.max;

const G_KNOTS = [6.0, 10.8, 11.2, 11.8, 12.2, 12.9, 13.1, 15.9, 16.1, 17.5, 19.0, 20.0, 21.0] as const;

/** One coefficient column: the colour basis j, the latitude basis k, and q_jk at each G knot, in µas (µas µm, µas µm³). */
interface Coefficient {
  readonly j: 0 | 1 | 2 | 3 | 4;
  readonly k: 0 | 1 | 2;
  readonly q: readonly number[];
}

/** Table 9, p. 16; a dash is 0. */
const Z5: readonly Coefficient[] = [
  { j: 0, k: 0, q: [-26.98, -27.23, -30.33, -33.54, -13.65, -19.53, -37.99, -38.33, -31.05, -29.18, -18.40, -12.65, -18.22] },
  { j: 0, k: 1, q: [-9.62, -3.07, -9.23, -10.08, -0.07, -1.64, 2.63, 5.61, 2.83, -0.09, 5.98, -4.57, -15.24] },
  { j: 0, k: 2, q: [27.40, 23.04, 9.08, 13.28, 9.35, 15.86, 16.14, 15.42, 8.59, 2.41, -6.46, -7.46, -18.54] },
  { j: 1, k: 0, q: [-25.1, 35.3, -88.4, -126.7, -111.4, -66.8, -5.7, 0, 0, 0, 0, 0, 0] },
  { j: 1, k: 1, q: [0, 15.7, -11.8, 11.6, 40.6, 20.6, 14.0, 18.7, 15.5, 24.5, 5.5, 97.9, 128.2] },
  { j: 2, k: 0, q: [-1257, -1257, -1257, -1257, -1257, -1257, -1257, -1189, -1404, -1165, 0, 0, 0] },
  { j: 3, k: 0, q: [0, 0, 0, 0, 0, 0, 107.9, 243.8, 105.5, 189.7, 0, 0, 0] },
  { j: 4, k: 0, q: [0, 0, 0, 0, 0, 0, 104.3, 155.2, 170.7, 325.0, 276.6, 0, 0] },
];

/** Table 10, p. 23. */
const Z6: readonly Coefficient[] = [
  { j: 0, k: 0, q: [-27.85, -28.91, -26.72, -29.04, -12.39, -18.99, -38.29, -36.83, -28.37, -24.68, -15.32, -13.73, -29.53] },
  { j: 0, k: 1, q: [-7.78, -3.57, -8.74, -9.69, -2.16, -1.93, 2.59, 4.20, 1.99, -1.37, 4.01, -10.92, -20.34] },
  { j: 0, k: 2, q: [27.47, 22.92, 9.36, 13.63, 10.23, 15.90, 16.20, 15.76, 9.28, 3.52, -6.03, -8.30, -18.74] },
  { j: 1, k: 0, q: [-32.1, 7.7, -30.3, -49.4, -92.6, -57.2, -10.5, 22.3, 50.4, 86.8, 29.2, -74.4, -39.5] },
  { j: 1, k: 1, q: [14.4, 12.6, 5.6, 36.3, 19.8, -8.0, 1.4, 11.1, 17.2, 19.8, 14.1, 196.4, 326.8] },
  { j: 1, k: 2, q: [9.5, 1.6, 17.2, 17.7, 27.6, 19.9, 0.4, 10.0, 13.7, 21.3, 0.4, -42.0, -262.3] },
  { j: 2, k: 0, q: [-67, -572, -1104, -1129, -365, -554, -960, -1367, -1351, -1380, -563, 536, 1598] },
];

/** The colour basis c_j(νeff), Appendix A. */
function colourBasis(nu: number): readonly [number, number, number, number, number] {
  return [
    1,
    Math.max(-0.24, Math.min(0.24, nu - 1.48)),
    Math.min(0.24, Math.max(0, 1.48 - nu)) ** 3,
    Math.min(0, nu - 1.24),
    Math.max(0, nu - 1.72),
  ];
}

/** Z(G, νeff, β) in µas for G inside the knots: q_jk interpolated linearly in G, summed over c_j(νeff) b_k(β), eq. (A.1). */
function biasMicroArcsec(table: readonly Coefficient[], g: number, nu: number, eclLatDeg: number): number {
  const i = G_KNOTS.findIndex((knot) => knot > g) - 1;
  const h = (g - G_KNOTS[i]) / (G_KNOTS[i + 1] - G_KNOTS[i]);
  const sinBeta = Math.sin((eclLatDeg * Math.PI) / 180);
  const c = colourBasis(nu);
  const b = [1, sinBeta, sinBeta ** 2 - 1 / 3];
  return table.reduce((z, { j, k, q }) => z + ((1 - h) * q[i] + h * q[i + 1]) * c[j] * b[k], 0);
}

/** The bias to subtract from a fitted solution's published parallax, or why there is none. */
export function lindegrenZeroPoint(solution: GaiaFittedSolution, gMag: number | null, eclLatDeg: number): ZeroPoint {
  const notApplied = (reason: ZeroPointNotApplied): ZeroPoint => ({ kind: 'not-applied', reason });
  if (gMag === null) return notApplied('no-g-magnitude');
  if (!inOpen(gMag, ZERO_POINT_G_RANGE)) return notApplied('g-magnitude-out-of-range');
  const five = solution.kind === 'five-parameter';
  const colour = five ? solution.nuEffUsedInAstrometry : solution.pseudocolour;
  if (!inOpen(colour, five ? ZERO_POINT_NU_EFF_RANGE : ZERO_POINT_PSEUDOCOLOUR_RANGE)) return notApplied('colour-out-of-range');
  return { kind: 'applied', zeroPointMas: biasMicroArcsec(five ? Z5 : Z6, gMag, colour, eclLatDeg) / 1000 };
}
