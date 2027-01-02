// GCVS variable-star catalogue parsing and per-Star cross-match.
// See README.md.
import {
  NO_CONSTELLATION_INDEX,
  VAR_TYPE_CEPHEID,
  VAR_TYPE_DSCT,
  VAR_TYPE_ECLIPSING,
  VAR_TYPE_ELLIPSOIDAL,
  VAR_TYPE_MIRA,
  VAR_TYPE_OTHER,
  VAR_TYPE_PULSATING,
  VAR_TYPE_RR_LYRAE,
  VAR_TYPE_SEMIREGULAR,
  VAR_TYPE_UNKNOWN,
} from '../../../../src/catalog-format/record/catalog-pure';
import { RA_HOURS_TO_DEG, TRUNCATED_JD_TO_JD_OFFSET } from '../../../../src/astro-core/astronomy-constants';
import { CON_INDEX } from '../constellations/constellations';
import { ascending } from '../../../../src/astro-core/order-pure';
import { sameEpoch, type MeasuredPosition } from '../../measured-position/measured-position-pure';
import type { NamedStar, VariableFields } from '../stars-parse';
import { attach, type Sorted } from '../../record/record-phase';
import type { GcvsIndex, GcvsMatch } from './gcvs-index';

/** The fields the GCVS cross-match reads. */
export type VariabilitySource = Pick<NamedStar, 'gaiaSourceId' | 'hip' | 'hd' | 'tyc' | 'gl' | 'desigCon' | 'vRange'>;

export function splitPipeDelimited(text: string): string[][] {
  const out: string[][] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    out.push(line.split('|').map((f) => f.trim()));
  }
  return out;
}

// GCVS designations in both files are space-padded fixed-width, e.g.
// "R     And *" or "Z     Peg". Trailing asterisk is an indicator we
// don't need; collapse internal whitespace to a single space.
export function normalizeGcvsName(raw: string): string {
  return raw
    .replace(/\*+$/, '')
    .trim()
    .replace(/\s+/g, ' ');
}

// Parse a possibly-annotated GCVS number field: entries may carry "<", ">",
// ":", "()" uncertainty markers or trailing "*"; strip them before parsing.
export function parseGcvsNumber(s: string): number | null {
  const t = s.trim().replace(/[<>():;*]/g, '').trim();
  if (!t) return null;
  const v = parseFloat(t);
  return Number.isFinite(v) ? v : null;
}

const GCVS_PLACE = /^(\d{2})(\d{2})(\d{2}(?:\.\d*)?)\s+([+-])(\d{2})(\d{2})(\d{2}(?:\.\d*)?)/;

/** Where GCVS puts the variable (`hhmmss.ss +ddmmss.s`, J2000 axes), at its own epoch; null where either cell is blank. */
export function parseGcvsPlace(coordinates: string, epochCell: string): MeasuredPosition | null {
  const m = GCVS_PLACE.exec(coordinates.trim());
  const epoch = parseGcvsNumber(epochCell);
  if (m === null || epoch === null) return null;
  const sexagesimal = (whole: string, minutes: string, seconds: string): number => Number(whole) + Number(minutes) / 60 + Number(seconds) / 3600;
  return {
    raDeg: sexagesimal(m[1], m[2], m[3]) * RA_HOURS_TO_DEG, decDeg: (m[4] === '-' ? -1 : 1) * sexagesimal(m[5], m[6], m[7]),
    epoch: sameEpoch(epoch), motion: null,
  };
}

// Matched by startsWith: an entry that begins with another must come before it.
// RV takes the generic code, its class being ambiguous (post-AGB).
const PULSATOR_PREFIXES: readonly (readonly [string, number])[] = [
  ['DCEP', VAR_TYPE_CEPHEID], ['BCEP', VAR_TYPE_DSCT], ['CEP', VAR_TYPE_CEPHEID],
  ['DSCT', VAR_TYPE_DSCT], ['GDOR', VAR_TYPE_DSCT], ['SXPHE', VAR_TYPE_DSCT],
  ['PVTEL', VAR_TYPE_DSCT], ['ACYG', VAR_TYPE_DSCT], ['ROAP', VAR_TYPE_DSCT],
  ['WVIR', VAR_TYPE_CEPHEID], ['CW', VAR_TYPE_CEPHEID],
  ['RR', VAR_TYPE_RR_LYRAE], ['RV', VAR_TYPE_PULSATING],
  ['SPB', VAR_TYPE_DSCT], ['LPB', VAR_TYPE_DSCT],
  ['SR', VAR_TYPE_SEMIREGULAR],
  ['ZZ', VAR_TYPE_DSCT],
  ['M', VAR_TYPE_MIRA], ['L', VAR_TYPE_SEMIREGULAR],
];

/** A GCVS type component's pulsator family, or null. */
function pulsatorFamily(component: string): number | null {
  return PULSATOR_PREFIXES.find(([prefix]) => component.startsWith(prefix))?.[1] ?? null;
}

// EP (eclipsed by a planet) must not match: a transiting planet's host is
// not a stellar multiple.
const ECLIPSING_COMPONENT = /\bE[ABW]?\b/;
const ELLIPSOIDAL_COMPONENT = /\bELL\b/;
const SPOTTED_ROTATOR = /^(ACVO?|BY|FKCOM|RS|SXARI)\b/;

/** Whether a GCVS type names a close pair anywhere in it: eclipsing (E, EA, EB, EW) or ellipsoidal. */
export function hasPairComponent(rawType: string): boolean {
  const t = rawType.toUpperCase();
  return ECLIPSING_COMPONENT.test(t) || ELLIPSOIDAL_COMPONENT.test(t);
}

/** Classify a GCVS variability-type column ("EA", "EA/RS", "M", "DCEP",
 *  "RRAB", "SR", "ZAND", "UGSU", ...) into the runtime enum. Composite
 *  types: ./README.md. */
export function classifyGcvsVarType(rawType: string | null | undefined): number {
  if (!rawType) return VAR_TYPE_UNKNOWN;
  const t = rawType.trim().toUpperCase();
  if (!t) return VAR_TYPE_UNKNOWN;
  const parts = t.split(/[+/|]/).map((p) => p.trim()).filter(Boolean);
  const leading = pulsatorFamily(parts[0]);
  if (leading !== null) return leading;
  if (SPOTTED_ROTATOR.test(parts[0])) return VAR_TYPE_OTHER;
  if (ECLIPSING_COMPONENT.test(t)) return VAR_TYPE_ECLIPSING;
  if (ELLIPSOIDAL_COMPONENT.test(t)) return VAR_TYPE_ELLIPSOIDAL;
  for (const part of parts) {
    const family = pulsatorFamily(part);
    if (family !== null) return family;
  }
  return VAR_TYPE_OTHER;
}

/** True when GCVS "EP" (eclipsing-by-planet) is the star's SOLE
 *  variability class. A transiting-planet host has no intrinsic
 *  variability (the dip is extrinsic occlusion by a planet) and is not
 *  a stellar multiple, so it earns neither a variable ring/pulse nor
 *  multi-star wings — the cross-match drops it entirely. A superimposed
 *  intrinsic pulsator ("EP+DSCT") classifies as that pulsator and keeps
 *  its ring, so it returns false here. */
export function isPlanetaryTransitOnly(rawType: string | null | undefined): boolean {
  if (!rawType) return false;
  if (!/\bEP\b/.test(rawType.trim().toUpperCase())) return false;
  return classifyGcvsVarType(rawType) === VAR_TYPE_OTHER;
}

const OUTBURST_COMPONENT = /^(N(A|AB|B|C|R)?|UG(SS|SU|Z)?):?$/;

/** Whether the first kind a GCVS type names, the one its period belongs to, is a nova or dwarf nova. */
const leadsWithOutbursts = (rawType: string): boolean => OUTBURST_COMPONENT.test(rawType.trim().toUpperCase().split(/[+/|]/)[0].trim());

/** README.md#outbursting-stars */
export function onlyErupts(rawType: string): boolean {
  return leadsWithOutbursts(rawType) && !hasPairComponent(rawType);
}

// GCVS gives FG Sge a type of its own, '*', yet its dust has hidden it since 1992: Arkhipova 2022 (/data/papers/index.md#arkhipova2022).
const DUST_DIMMED_BY_NAME: ReadonlySet<string> = new Set(['FG Sge']);
const DUST_DIMMED_TYPE = /^RCB:?$/;

/** Whether the star's own dust hides or dims it, so its faint readings measure the dust: README.md#dust-dimmed-stars. */
export function isDustDimmed(name: string, rawType: string): boolean {
  return DUST_DIMMED_TYPE.test(rawType.trim().toUpperCase()) || DUST_DIMMED_BY_NAME.has(name);
}

/** The V a star swings between: its level and its amplitude in one value. */
export interface VRange {
  /** At maximum light, so the smaller number. */
  readonly max: number;
  readonly min: number;
}

export const middleOf = ({ max, min }: VRange): number => (max + min) / 2;
export const amplitudeOf = ({ max, min }: VRange): number => min - max;

export interface VarStarData {
  periodDays: number;
  amplitudeMag: number;
  /** The two magnitudes `amplitudeMag` spans; null where GCVS prints no V for one of them. */
  vRange: VRange | null;
  /** Encoded VAR_TYPE_* from `classifyGcvsVarType`. */
  varType: number;
  epochJd: number | null;
}

/** Why a star is drawn steady whatever period any catalogue gives it. */
export type SteadyReason = 'dust-dimmed' | 'erupts';

const steadyReason = (name: string, rawType: string): SteadyReason | null =>
  (isDustDimmed(name, rawType) ? 'dust-dimmed' : onlyErupts(rawType) ? 'erupts' : null);

export interface GcvsEntry {
  /** Null where the entry states no usable period and amplitude. */
  readonly variability: VarStarData | null;
  /** Its type names a close pair, with a period or not. */
  readonly closePair: boolean;
  /** Magnitude at maximum light, null where it is stated in another band. */
  readonly maxV: number | null;
  readonly steady: SteadyReason | null;
  readonly place: MeasuredPosition | null;
}

/** Every entry by designation, bare transiting-planet hosts aside. */
export type GcvsMain = ReadonlyMap<string, GcvsEntry>;

export interface VarStarXref {
  byHip: Map<number, string>;
  byHd: Map<number, string>;
  byGaia: Map<string, string>;
}

// gcvs5.txt column indices (pipe-delimited, ~22 fields).
const GCVS_MAIN_MIN_FIELDS = 12;
const GCVS_MAIN_COL_NAME = 1;
const GCVS_MAIN_COL_COORDINATES = 2;
const GCVS_MAIN_COL_TYPE = 3;
const GCVS_MAIN_COL_MAX_MAG = 4;
const GCVS_MAIN_COL_MIN_MAG = 5;
const GCVS_MAIN_COL_BAND = 7;
const GCVS_V_BAND = 'V';
const GCVS_MAIN_COL_EPOCH = 8;
const GCVS_MAIN_COL_PERIOD = 10;
const GCVS_MAIN_COL_COORDINATE_EPOCH = 16;

// crossid.txt column indices (pipe-delimited).
const GCVS_CROSSID_COL_LEFT = 0;   // "<CATALOG> <NUM>"
const GCVS_CROSSID_COL_RIGHT = 1;  // "= <GCVS_NAME>"

export function parseGcvsMain(text: string): GcvsMain {
  const entries = new Map<string, GcvsEntry>();
  for (const fields of splitPipeDelimited(text)) {
    if (fields.length < GCVS_MAIN_MIN_FIELDS) continue;
    const name = normalizeGcvsName(fields[GCVS_MAIN_COL_NAME] ?? '');
    if (!name) continue;
    // A bare transiting-planet host is neither an intrinsic variable nor
    // a stellar multiple — drop it so it renders as an ordinary star.
    if (isPlanetaryTransitOnly(fields[GCVS_MAIN_COL_TYPE])) continue;
    entries.set(name, {
      variability: variabilityOf(fields),
      closePair: hasPairComponent(fields[GCVS_MAIN_COL_TYPE]),
      maxV: fields[GCVS_MAIN_COL_BAND] === GCVS_V_BAND ? parseGcvsNumber(fields[GCVS_MAIN_COL_MAX_MAG]) : null,
      steady: steadyReason(name, fields[GCVS_MAIN_COL_TYPE]),
      place: parseGcvsPlace(fields[GCVS_MAIN_COL_COORDINATES], fields[GCVS_MAIN_COL_COORDINATE_EPOCH] ?? ''),
    });
  }
  return entries;
}

/** What the magnitude cells say of the swing: a bracketed minimum IS the amplitude, its minimum unknown; otherwise the two are a range. */
function swingOf(fields: readonly string[]): Pick<VarStarData, 'amplitudeMag' | 'vRange'> | null {
  const minCell = (fields[GCVS_MAIN_COL_MIN_MAG] ?? '').trim();
  const min = parseGcvsNumber(minCell);
  if (min === null) return null;
  if (minCell.startsWith('(')) return { amplitudeMag: min, vRange: null };
  const max = parseGcvsNumber(fields[GCVS_MAIN_COL_MAX_MAG] ?? '');
  if (max === null) return null;
  return { amplitudeMag: amplitudeOf({ max, min }), vRange: fields[GCVS_MAIN_COL_BAND] === GCVS_V_BAND ? { max, min } : null };
}

function variabilityOf(fields: readonly string[]): VarStarData | null {
  const rawType = fields[GCVS_MAIN_COL_TYPE];
  const periodCell = fields[GCVS_MAIN_COL_PERIOD] ?? '';
  const periodDays = parseGcvsNumber(periodCell);
  if (periodDays === null || periodDays <= 0 || onlyErupts(rawType)) return null;
  // README.md#outbursting-stars: a bracketed period is the time between outbursts.
  if (leadsWithOutbursts(rawType) && periodCell.trim().startsWith('(')) return null;
  const swing = swingOf(fields);
  if (swing === null || swing.amplitudeMag <= 0) return null;
  const epoch = parseGcvsNumber(fields[GCVS_MAIN_COL_EPOCH] ?? '');
  return {
    periodDays, ...swing,
    varType: classifyGcvsVarType(fields[GCVS_MAIN_COL_TYPE]),
    epochJd: epoch === null ? null : TRUNCATED_JD_TO_JD_OFFSET + epoch,
  };
}

export function parseGcvsCrossref(text: string): VarStarXref {
  const byHip = new Map<number, string>();
  const byHd = new Map<number, string>();
  for (const fields of splitPipeDelimited(text)) {
    // Each line: "<CATALOG> <NUM>          | = <GCVS_NAME>  | | |"
    // We only care about Hip and HD, the keys the cross-match below reads.
    const leftRaw = fields[GCVS_CROSSID_COL_LEFT] ?? '';
    const rightRaw = fields[GCVS_CROSSID_COL_RIGHT] ?? '';
    if (!leftRaw || !rightRaw) continue;

    // Left side examples: "Hip  000008", "HD   000015"
    const leftMatch = leftRaw.match(/^(\w+)\s+(\d+)/);
    if (!leftMatch) continue;
    const prefix = leftMatch[1].toLowerCase();
    if (prefix !== 'hip' && prefix !== 'hd') continue;
    const num = parseInt(leftMatch[2], 10);
    if (!Number.isFinite(num) || num <= 0) continue;

    // Right side: "=<GCVS_NAME>", strip the leading "=" and normalize.
    const rightMatch = rightRaw.match(/^=\s*(.+?)\s*$/);
    if (!rightMatch) continue;
    const gcvsName = normalizeGcvsName(rightMatch[1]);
    if (!gcvsName) continue;

    if (prefix === 'hip') byHip.set(num, gcvsName);
    else byHd.set(num, gcvsName);
  }
  return { byHip, byHd, byGaia: new Map() };
}

// Bridge the HIP-keyed half of the crossref onto gaia_source_id via the
// canonical Gaia DR3 ↔ HIP cross-walk. Mutates xref.byGaia in place.
//
// Two HIPs can resolve to the same gaia_source_id (Gaia fit only the
// primary of a close visual pair, so the secondary's HIP cross-walks to
// the primary's source). Resolution is lowest-HIP-wins — deterministic
// across refreshes rather than crossid.txt insertion order — and each
// collision is logged so a future gaia_dr3_hip_xmatch refresh surfaces
// as a warning, not a silent overwrite.
export function bridgeGcvsByGaia(
  xref: VarStarXref,
  hipToGaia: ReadonlyMap<number, string>,
): void {
  xref.byGaia.clear();
  const hipsByGaia = new Map<string, number[]>();
  for (const [hip] of xref.byHip) {
    const gaia = hipToGaia.get(hip);
    if (!gaia) continue;
    const hips = hipsByGaia.get(gaia);
    if (hips) hips.push(hip);
    else hipsByGaia.set(gaia, [hip]);
  }
  for (const [gaia, hips] of hipsByGaia) {
    hips.sort(ascending);
    if (hips.length > 1) {
      console.warn(
        `GCVS bridge: gaia_source_id ${gaia} reached from HIPs [${hips.join(', ')}] — keeping first.`,
      );
    }
    xref.byGaia.set(gaia, xref.byHip.get(hips[0])!);
  }
}

/** The constellation a GCVS designation is named for, read off the designation
 *  itself: "LT Vul" is named for Vulpecula whatever any catalogue's editorial
 *  column says. `NO_CONSTELLATION_INDEX` for the designations that carry no
 *  constellation at all — NSV numbers, `LMC V0471` — which is why the caller
 *  treats it as "no opinion" rather than "no constellation". */
export function gcvsDesignationConIndex(gcvsName: string): number {
  const suffix = gcvsName.trim().split(/\s+/).pop() ?? '';
  return CON_INDEX.get(suffix.toLowerCase()) ?? NO_CONSTELLATION_INDEX;
}

/** The gcvs stage's count block. */
export type GcvsCounts = {
  /** Entries stating a variability the viewer can draw. */
  gcvsEntries: number;
  /** GCVS cross-reference Hipparcos lookups. */
  gcvsHipXrefs: number;
  /** GCVS cross-reference Henry Draper lookups. */
  gcvsHdXrefs: number;
  /** GCVS xrefs bridged from byHip via gaia_dr3_hip_xmatch.tsv onto
   *  gaia_source_id as primary key. */
  gcvsGaiaXrefs: number;
  /** Variables matched into the catalog with a renderable period, by the
   *  cross-reference that resolved them. */
  gcvsMatched: number;
  gcvsMatchedByGaia: number;
  gcvsMatchedByHip: number;
  gcvsMatchedByHd: number;
  /** Stars that resolved a GCVS designation (attached as `gcvsName` for
   *  search), a superset of `gcvsMatched`: a variable with no renderable
   *  period (flare stars, RCB, irregular, novae — Proxima = V0645 Cen,
   *  R CrB, T Tau, V1500 Cyg) is searchable by name but has no pulsation. */
  gcvsNamed: number;
  /** Stars a cross-reference gives a variable's name, standing away from where GCVS puts it. */
  gcvsRefusedByPlace: number;
};

export function gcvsSummary(c: GcvsCounts): string {
  return `${c.gcvsEntries} GCVS entries with a drawable variability, ${c.gcvsHipXrefs} Hip + ${c.gcvsHdXrefs} HD + ${c.gcvsGaiaXrefs} Gaia xrefs, `
    + `${c.gcvsNamed} named for search (${c.gcvsMatched} with a renderable period: `
    + `gaia=${c.gcvsMatchedByGaia}, hip=${c.gcvsMatchedByHip}, hd=${c.gcvsMatchedByHd}), ${c.gcvsRefusedByPlace} refused by GCVS's position`;
}

// The resolved designation is attached as `gcvsName` (search) whenever a
// name resolves; period / amplitude / varType (rendering) apply only when
// the GCVS main table also gave that name a period — the two gates are
// independent, so aperiodic variables stay findable by name.
export function applyVariability<S extends VariabilitySource>(
  stars: Sorted<S>,
  gcvs: GcvsIndex,
): { records: Sorted<S & VariableFields>; counts: GcvsCounts } {
  const matched: Record<GcvsMatch['by'], number> = { gaia: 0, hip: 0, hd: 0 };
  let named = 0;
  let refusedByPlace = 0;
  const records = attach(stars, (s): VariableFields => {
    const fields: VariableFields = { periodDays: 0, amplitudeMag: 0, varType: 0, gcvsEpochJd: null, pairComponent: false, gcvsName: null };
    const match = gcvs.match(s);
    if (match === null) return fields;
    if (match.kind === 'elsewhere') {
      refusedByPlace++;
      return fields;
    }
    fields.gcvsName = match.name;
    fields.pairComponent = match.entry?.closePair ?? false;
    named++;
    // A GCVS designation names its own constellation (LT Vul is Vulpecula's
    // whatever any catalogue column says), but it fills `desigCon` only
    // where IV/27A left it empty. On the 8 records where the two disagree the
    // star carries BOTH a Bayer/Flamsteed designation and a variable name, in
    // different constellations (TY Crv is Crater's 'N Crt'), and one uint8
    // cannot serve both: IV/27A wins because its consumers BUILD the label
    // from this field, while a GCVS label reads the constellation out of the
    // designation string itself and only loses its expanded alias.
    const desigCon = gcvsDesignationConIndex(match.name);
    if (desigCon !== NO_CONSTELLATION_INDEX
        && s.desigCon.via === 'none') {
      s.desigCon = { via: 'gcvs', index: desigCon };
    }
    const data = match.entry?.variability ?? null;
    if (data === null) return fields;
    fields.periodDays = data.periodDays;
    fields.amplitudeMag = s.vRange === null ? data.amplitudeMag : amplitudeOf(s.vRange);
    fields.varType = data.varType;
    fields.gcvsEpochJd = data.epochJd;
    matched[match.by]++;
    return fields;
  });
  return { records, counts: {
    ...gcvs.sizes,
    gcvsMatched: matched.gaia + matched.hip + matched.hd,
    gcvsMatchedByGaia: matched.gaia,
    gcvsMatchedByHip: matched.hip,
    gcvsMatchedByHd: matched.hd,
    gcvsNamed: named,
    gcvsRefusedByPlace: refusedByPlace,
  } };
}
