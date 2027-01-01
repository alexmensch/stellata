// The BP−RP a star's published relations read: Gaia's own, or Tycho-2's where Gaia's mixes in a neighbour. See README.md#whose-colour-it-is.

import type { ManifestRecord } from '../../membership/membership-manifest-tsv';
import type { TycSources } from '../../parse/gaia-xmatch';
import type { Tycho2Row } from '../../tycho2-parse';
import { sourceRowRef, type AnySourceRowRef, type RowKeyed } from '../../../util/sources/row-ref-pure';
import { RIELLO_BP_RP_MAX, RIELLO_BP_RP_MIN, calibratedPhotometry, polynomial, type CalibratedPhotometry, type GaiaPhotometry, type GatedValue } from './gaia-photometry-pure';

/** Riello 2021 (/data/papers/index.md#riello2021): the VEGAMAG zero points the archive's magnitudes are on. */
export const EDR3_ZERO_POINT = { g: 25.6874, bp: 25.3385, rp: 24.7479 } as const;

/** Riello 2021 (/data/papers/index.md#riello2021) Table 2: the flux excess factor of an isolated star against BP−RP. */
export const EXCESS_LOCUS = [
  { below: 0.5, coeffs: [1.154360, 0.033772, 0.032277] },
  { below: 4.0, coeffs: [1.162004, 0.011464, 0.049255, -0.005879] },
  { below: Infinity, coeffs: [1.057572, 0.140537] },
] as const;

/** Riello 2021 (/data/papers/index.md#riello2021) Table C.2: BP−RP as a cubic in `BT−VT`, ascending powers. */
export const RIELLO_BP_RP_FROM_BT_VT_COEFFS = [0.02621, 1.458, -0.6176, 0.1817] as const;
/** That relation's published scatter. */
export const RIELLO_BP_RP_FROM_BT_VT_SIGMA = 0.06834;
/** Table C.2 of the same: `G − VT` as a cubic in `BT−VT`, ascending powers. */
export const RIELLO_G_MINUS_VT_COEFFS = [-0.01072, -0.2870, 0.05807, -0.06791] as const;
/** Where both relations above start to hold. */
export const RIELLO_BT_VT_MIN = -0.2;
/** Table C.1 of the same, its note: redder than this the relation holds for M giants only. */
export const RIELLO_BT_VT_GIANT_ONLY = 1.7;

/** The long side of Gaia's BP/RP window (Riello 2021, /data/papers/index.md#riello2021). */
export const MIXING_NEIGHBOUR_ARCSEC = 3.5;

/** What a Tycho-2 entry's BT and VT say Gaia would measure of the same light. */
export interface Tycho2Colour {
  readonly bpMinusRp: number;
  /** The relation's scatter and the bands' own errors through it. */
  readonly bpMinusRpError: number;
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

const fluxOf = (zeroPoint: number, mag: number): number => 10 ** (0.4 * (zeroPoint - mag));

/** The BP and RP flux an isolated star of this G flux and colour gives. */
function isolatedFlux(g: number, bpMinusRp: number): { readonly bp: number; readonly rp: number } {
  const { coeffs } = EXCESS_LOCUS.find(({ below }) => bpMinusRp < below) ?? EXCESS_LOCUS[EXCESS_LOCUS.length - 1];
  const bpOverRp = fluxOf(EDR3_ZERO_POINT.bp - EDR3_ZERO_POINT.rp, bpMinusRp);
  const rp = (g * polynomial(coeffs, bpMinusRp)) / (1 + bpOverRp);
  return { bp: bpOverRp * rp, rp };
}

const BISECTIONS = 40;

/** The colour furthest from `from` towards `limit` that still holds. */
function furthest(from: number, limit: number, holds: (bpMinusRp: number) => boolean): number {
  if (holds(limit)) return limit;
  let [inside, outside] = [from, limit];
  for (let i = 0; i < BISECTIONS; i++) {
    const mid = (inside + outside) / 2;
    if (holds(mid)) inside = mid;
    else outside = mid;
  }
  return inside;
}

/** The colours the star itself can have. A neighbour only adds light, so an isolated star of its G and that colour gives no more BP,
 *  and no more RP, than was measured. */
export function possibleColours({ gMag, bpMag, rpMag, bpMinusRp }: CalibratedPhotometry): readonly [bluest: number, reddest: number] {
  const g = fluxOf(EDR3_ZERO_POINT.g, gMag);
  const bp = fluxOf(EDR3_ZERO_POINT.bp, bpMag);
  const rp = fluxOf(EDR3_ZERO_POINT.rp, rpMag);
  if (isolatedFlux(g, bpMinusRp).rp >= rp) return [bpMinusRp, bpMinusRp];
  return [
    furthest(bpMinusRp, RIELLO_BP_RP_MIN, (x) => isolatedFlux(g, x).bp <= bp),
    furthest(bpMinusRp, RIELLO_BP_RP_MAX, (x) => isolatedFlux(g, x).rp <= rp),
  ];
}

/** How far Gaia's colour may be from the star's own: README.md#each-colours-error. */
export function gaiaColourError(calibrated: CalibratedPhotometry): number {
  const [blue, red] = possibleColours(calibrated).map((x) => x - calibrated.bpMinusRp);
  return Math.sqrt((blue * blue + blue * red + red * red) / 3);
}

/** The colour of a Tycho-2 entry measured apart from a close neighbour, or null where it was not or the relations do not hold. */
export function separatedColour(
  row: Pick<Tycho2Row, 'btMag' | 'vtMag' | 'btMagError' | 'vtMagError' | 'nearestEntryArcsec' | 'ref'> | undefined,
): Tycho2Colour | null {
  if (row === undefined || row.nearestEntryArcsec === null || row.nearestEntryArcsec > MIXING_NEIGHBOUR_ARCSEC) return null;
  const { btMag, vtMag, btMagError, vtMagError, ref } = row;
  if (btMag === null || vtMag === null || btMagError === null || vtMagError === null) return null;
  const colour = btMag - vtMag;
  if (colour < RIELLO_BT_VT_MIN || colour > RIELLO_BT_VT_GIANT_ONLY) return null;
  const [, linear, square, cube] = RIELLO_BP_RP_FROM_BT_VT_COEFFS;
  const slope = linear + 2 * square * colour + 3 * cube * colour ** 2;
  return {
    bpMinusRp: polynomial(RIELLO_BP_RP_FROM_BT_VT_COEFFS, colour),
    bpMinusRpError: Math.hypot(RIELLO_BP_RP_FROM_BT_VT_SIGMA, slope * btMagError, slope * vtMagError),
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

/** Whichever colour has the smaller error: README.md#whose-colour-it-is. Null where the Gaia row fails `calibratedPhotometry`, so no relation applies whatever the colour. */
export function starColour(
  photometry: GaiaPhotometry & { readonly ref: AnySourceRowRef }, tycho2Colour: Tycho2Colour | null,
): StarColour | null {
  const calibrated = calibratedPhotometry(photometry);
  if (calibrated === null) return null;
  const { gMag, bpMinusRp } = calibrated;
  return tycho2Colour !== null && Math.hypot(tycho2Colour.bpMinusRpError, tycho2Colour.gMag - gMag) < gaiaColourError(calibrated)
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
