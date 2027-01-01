// The BP−RP a star's published relations read: Gaia's own, or Tycho-2's where Gaia's mixes in a neighbour. See README.md#whose-colour-it-is.

import type { ManifestRecord } from '../../membership/membership-manifest-tsv';
import type { TycSources } from '../../parse/gaia-xmatch';
import type { Tycho2Row } from '../../tycho2-parse';
import { sourceRowRef, type AnySourceRowRef, type RowKeyed } from '../../../util/sources/row-ref-pure';
import { calibratedPhotometry, polynomial, type CalibratedPhotometry, type GaiaPhotometry, type GatedValue } from './gaia-photometry-pure';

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

/** Measured, not published: past it Tycho-2's colour is the further one (README.md#whose-colour-it-is). */
export const MIXED_COLOUR_BP_RP_MAX = 1.75;

/** Riello 2021 (/data/papers/index.md#riello2021) Table C.2: BP−RP as a cubic in `BT−VT`, ascending powers. */
export const RIELLO_BP_RP_FROM_BT_VT_COEFFS = [0.02621, 1.458, -0.6176, 0.1817] as const;
/** Table C.2 of the same: `G − VT` as a cubic in `BT−VT`, ascending powers. */
export const RIELLO_G_MINUS_VT_COEFFS = [-0.01072, -0.2870, 0.05807, -0.06791] as const;
/** Where both relations above start to hold. */
export const RIELLO_BT_VT_MIN = -0.2;
/** Table C.1 of the same, its note: redder than this the relation holds for M giants only. */
export const RIELLO_BT_VT_GIANT_ONLY = 1.7;

/** The long side of Gaia's BP/RP window (Riello 2021, /data/papers/index.md#riello2021). */
export const MIXING_NEIGHBOUR_ARCSEC = 3.5;
/** README.md#where-the-excess-bound-comes-from */
export const TYCHO2_COLOUR_ERROR_MAX = 0.1;

/** README.md#the-entry-must-be-the-stars-own-light */
export const ENTRY_G_TOLERANCE = 0.3;

/** What a Tycho-2 entry's BT and VT say Gaia would measure of the same light. */
export interface Tycho2Colour {
  readonly bpMinusRp: number;
  readonly gMag: number;
  readonly evidence: readonly AnySourceRowRef[];
}

export type ColourFrom = 'gaia' | 'tycho2';

/** G with the colour the relations are to read, and every row that choice rests on. */
export interface StarColour {
  readonly gMag: number;
  readonly bpMinusRp: number;
  readonly colourFrom: ColourFrom;
  /** The Gaia row first, then the rows behind another source's colour. */
  readonly evidence: readonly AnySourceRowRef[];
}

/** C* of Riello 2021 (/data/papers/index.md#riello2021): how far the BP and RP light together exceeds what the star's own G allows at its colour. */
export function correctedFluxExcess({ gMag, bpMag, rpMag, bpMinusRp }: CalibratedPhotometry): number {
  const flux = (zeroPoint: number, mag: number): number => 10 ** (0.4 * (zeroPoint - mag));
  const factor = (flux(EDR3_ZERO_POINT.bp, bpMag) + flux(EDR3_ZERO_POINT.rp, rpMag)) / flux(EDR3_ZERO_POINT.g, gMag);
  const { coeffs } = EXCESS_LOCUS.find(({ below }) => bpMinusRp < below) ?? EXCESS_LOCUS[EXCESS_LOCUS.length - 1];
  return factor - polynomial(coeffs, bpMinusRp);
}

/** The colour of a Tycho-2 entry measured apart from a close neighbour, or null where it was not or its colour is unusable. */
export function separatedColour(
  row: Pick<Tycho2Row, 'btMag' | 'vtMag' | 'btMagError' | 'vtMagError' | 'nearestEntryArcsec' | 'ref'> | undefined,
): Tycho2Colour | null {
  if (row === undefined || row.nearestEntryArcsec === null || row.nearestEntryArcsec > MIXING_NEIGHBOUR_ARCSEC) return null;
  const { btMag, vtMag, btMagError, vtMagError, ref } = row;
  if (btMag === null || vtMag === null || btMagError === null || vtMagError === null) return null;
  if (Math.hypot(btMagError, vtMagError) >= TYCHO2_COLOUR_ERROR_MAX) return null;
  const colour = btMag - vtMag;
  if (colour < RIELLO_BT_VT_MIN || colour > RIELLO_BT_VT_GIANT_ONLY) return null;
  return {
    bpMinusRp: polynomial(RIELLO_BP_RP_FROM_BT_VT_COEFFS, colour),
    gMag: vtMag + polynomial(RIELLO_G_MINUS_VT_COEFFS, colour),
    evidence: [ref],
  };
}

/** The entries `separatedColour` answers for. */
export function separatedEntries(tycho2: ReadonlyMap<string, Tycho2Row>): Set<string> {
  return new Set([...tycho2].flatMap(([tyc, row]) => (separatedColour(row) === null ? [] : [tyc])));
}

/** An entry by Gaia source, with the cross-match row that names it. */
export type MatchedEntries = ReadonlyMap<string, { readonly tyc: string; readonly ref: AnySourceRowRef }>;

/** README.md#whose-colour-it-is. */
export function matchedEntries(
  separated: ReadonlySet<string>, records: Iterable<Pick<ManifestRecord, 'tyc'>>, sourceOf: Pick<TycSources, 'get'>, match: RowKeyed<string>,
): MatchedEntries {
  const owned = new Set<string>();
  for (const { tyc } of records) if (tyc !== null && separated.has(tyc)) owned.add(tyc);
  const bySource = new Map<string, string[]>();
  for (const tyc of separated) {
    const source = sourceOf.get(tyc);
    if (source !== undefined) bySource.set(source, [...(bySource.get(source) ?? []), tyc]);
  }
  return new Map([...bySource].flatMap(([source, tycs]) => (tycs.length === 1 && !owned.has(tycs[0]) ? [[source, { tyc: tycs[0], ref: sourceRowRef(match, tycs[0]) }] as const] : [])));
}

export interface Tycho2Entries {
  readonly tycho2: ReadonlyMap<string, Tycho2Row>;
  readonly matched: MatchedEntries;
}

/** The separated colour of a star by its own TYC, or by its source's match where it has none. */
export function tycho2ColourOf(star: { readonly sourceId: string | null; readonly tyc: string | null }, { tycho2, matched }: Tycho2Entries): Tycho2Colour | null {
  if (star.tyc !== null) return separatedColour(tycho2.get(star.tyc));
  const match = star.sourceId === null ? undefined : matched.get(star.sourceId);
  const colour = match === undefined ? null : separatedColour(tycho2.get(match.tyc));
  return colour === null ? null : { ...colour, evidence: [...colour.evidence, match!.ref] };
}

/** Null where the Gaia row fails `calibratedPhotometry`, so no relation applies whatever the colour. */
export function starColour(
  photometry: GaiaPhotometry & { readonly ref: AnySourceRowRef }, tycho2Colour: Tycho2Colour | null,
): StarColour | null {
  const calibrated = calibratedPhotometry(photometry);
  if (calibrated === null) return null;
  const { gMag, bpMinusRp } = calibrated;
  const mixed = bpMinusRp <= MIXED_COLOUR_BP_RP_MAX && correctedFluxExcess(calibrated) > MIXED_COLOUR_EXCESS;
  return mixed && tycho2Colour !== null && Math.abs(tycho2Colour.gMag - gMag) < ENTRY_G_TOLERANCE
    ? { gMag, bpMinusRp: tycho2Colour.bpMinusRp, colourFrom: 'tycho2', evidence: [photometry.ref, ...tycho2Colour.evidence] }
    : { gMag, bpMinusRp, colourFrom: 'gaia', evidence: [photometry.ref] };
}

/** A published relation's value at the star's colour with whose colour it was, or the gate that refused it. */
export function throughRelation(
  photometry: GaiaPhotometry & { readonly ref: AnySourceRowRef }, tycho2Colour: Tycho2Colour | null, relation: (star: StarColour) => GatedValue,
): (Extract<GatedValue, { kind: 'value' }> & Pick<StarColour, 'colourFrom' | 'evidence'>) | Extract<GatedValue, { kind: 'refused' }> {
  const star = starColour(photometry, tycho2Colour);
  if (star === null) return { kind: 'refused', reason: 'uncalibrated' };
  const answer = relation(star);
  return answer.kind === 'refused' ? answer : { ...answer, colourFrom: star.colourFrom, evidence: star.evidence };
}
