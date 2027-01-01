// The BP−RP a star's published relations read: Gaia's own, or Tycho-2's where Gaia's mixes in a neighbour. See README.md#whose-colour-it-is.

import type { CitedValue } from '../../cascade-result';
import type { TycSources } from '../../parse/gaia-xmatch';
import type { Tycho2Row } from '../../tycho2-parse';
import type { AnySourceRowRef } from '../../../util/sources/row-ref-pure';
import { GIANT_ONLY_BP_RP, calibratedPhotometry, polynomial, type CalibratedPhotometry, type GaiaPhotometry } from './gaia-photometry-pure';

/** Riello 2021 (/data/papers/index.md#riello2021): the VEGAMAG zero points the archive's magnitudes are on. */
export const EDR3_ZERO_POINT = { g: 25.6874, bp: 25.3385, rp: 24.7479 } as const;

/** Riello 2021 (/data/papers/index.md#riello2021) Table 2: the flux excess factor of an isolated star against BP−RP. */
export const EXCESS_LOCUS = [
  { below: 0.5, coeffs: [1.154360, 0.033772, 0.032277] },
  { below: 4.0, coeffs: [1.162004, 0.011464, 0.049255, -0.005879] },
  { below: Infinity, coeffs: [1.057572, 0.140537] },
] as const;

/** Corrected excess above which Tycho-2's colour is the nearer one: README.md#where-the-excess-bound-comes-from. */
export const MIXED_COLOUR_EXCESS = 0.1;

/** Riello 2021 (/data/papers/index.md#riello2021) Table C.2: BP−RP as a cubic in `BT−VT`, ascending powers. */
export const RIELLO_BP_RP_FROM_BT_VT_COEFFS = [0.02621, 1.458, -0.6176, 0.1817] as const;
export const RIELLO_BT_VT_MIN = -0.3;
/** Table C.1 note: redder than this the relation holds for M giants only. */
export const RIELLO_BT_VT_GIANT_ONLY = 1.7;

/** A neighbour nearer than this shares Gaia's BP/RP window. */
export const MIXING_NEIGHBOUR_ARCSEC = 5;
export const TYCHO2_COLOUR_ERROR_MAX = 0.1;

export type ColourFrom = 'gaia' | 'tycho2';

/** G with the colour the relations are to read, and the rows both came from. */
export interface StarColour {
  readonly gMag: number;
  readonly bpMinusRp: number;
  readonly colourFrom: ColourFrom;
  readonly colourRef: AnySourceRowRef;
}

/** Riello 2021's C*: how far the BP and RP light together exceeds what the star's own G allows at its colour. */
export function correctedFluxExcess({ gMag, bpMag, rpMag, bpMinusRp }: CalibratedPhotometry): number {
  const flux = (zeroPoint: number, mag: number): number => 10 ** (0.4 * (zeroPoint - mag));
  const factor = (flux(EDR3_ZERO_POINT.bp, bpMag) + flux(EDR3_ZERO_POINT.rp, rpMag)) / flux(EDR3_ZERO_POINT.g, gMag);
  const { coeffs } = EXCESS_LOCUS.find(({ below }) => bpMinusRp < below) ?? EXCESS_LOCUS[EXCESS_LOCUS.length - 1];
  return factor - polynomial(coeffs, bpMinusRp);
}

/** BP−RP from a Tycho-2 entry measured apart from a close neighbour, or null where it was not or its colour is unusable. */
export function separatedColour(
  row: Pick<Tycho2Row, 'btMag' | 'vtMag' | 'btMagError' | 'vtMagError' | 'nearestEntryArcsec' | 'ref'> | undefined,
): CitedValue<number> | null {
  if (row === undefined || row.nearestEntryArcsec === null || row.nearestEntryArcsec > MIXING_NEIGHBOUR_ARCSEC) return null;
  const { btMag, vtMag, btMagError, vtMagError, ref } = row;
  if (btMag === null || vtMag === null || btMagError === null || vtMagError === null) return null;
  if (Math.hypot(btMagError, vtMagError) >= TYCHO2_COLOUR_ERROR_MAX) return null;
  const colour = btMag - vtMag;
  if (colour < RIELLO_BT_VT_MIN || colour > RIELLO_BT_VT_GIANT_ONLY) return null;
  return { value: polynomial(RIELLO_BP_RP_FROM_BT_VT_COEFFS, colour), ref };
}

/** The entries `separatedColour` answers for. */
export function separatedEntries(tycho2: ReadonlyMap<string, Tycho2Row>): Set<string> {
  return new Set([...tycho2].flatMap(([tyc, row]) => (separatedColour(row) === null ? [] : [tyc])));
}

/** TYC by Gaia source: README.md#whose-colour-it-is. */
export function matchedEntries(separated: ReadonlySet<string>, owned: ReadonlySet<string>, sourceOf: Pick<TycSources, 'get'>): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const tyc of separated) {
    const source = owned.has(tyc) ? undefined : sourceOf.get(tyc);
    if (source === undefined) continue;
    if (out.has(source)) ambiguous.add(source);
    out.set(source, tyc);
  }
  for (const source of ambiguous) out.delete(source);
  return out;
}

export interface Tycho2Entries {
  readonly tycho2: ReadonlyMap<string, Tycho2Row>;
  /** `matchedEntries`. */
  readonly matched: ReadonlyMap<string, string>;
}

/** The separated colour of a star by its own TYC, or by its source's match where it has none. */
export function tycho2ColourOf(star: { readonly sourceId: string | null; readonly tyc: string | null }, { tycho2, matched }: Tycho2Entries): CitedValue<number> | null {
  const tyc = star.tyc ?? (star.sourceId === null ? undefined : matched.get(star.sourceId));
  return tyc === undefined ? null : separatedColour(tycho2.get(tyc));
}

/** Null where the Gaia row fails `calibratedPhotometry`, so no relation applies whatever the colour. */
export function starColour(
  photometry: GaiaPhotometry & { readonly ref: AnySourceRowRef }, tycho2Colour: CitedValue<number> | null,
): StarColour | null {
  const calibrated = calibratedPhotometry(photometry);
  if (calibrated === null) return null;
  const { gMag, bpMinusRp } = calibrated;
  return tycho2Colour !== null && bpMinusRp <= GIANT_ONLY_BP_RP && correctedFluxExcess(calibrated) > MIXED_COLOUR_EXCESS
    ? { gMag, bpMinusRp: tycho2Colour.value, colourFrom: 'tycho2', colourRef: tycho2Colour.ref }
    : { gMag, bpMinusRp, colourFrom: 'gaia', colourRef: photometry.ref };
}
