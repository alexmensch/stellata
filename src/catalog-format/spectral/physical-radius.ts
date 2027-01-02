// Stefan-Boltzmann radius chain: effective temperature and bolometric
// correction by class, and the absolute-magnitude inverse. See README.md.

import { ballesterosBvFromTeff } from '../../astro-core/colour/blackbody-lut-pure';
import { SOLAR_BV_FALLBACK, type ApsisRow } from '../record/catalog-pure';
import {
  DEFAULT_SUBCLASS,
  LUM_CLASS_MAIN_SEQUENCE,
  type MkLetter,
  type MkLumClass,
  type SpectralInfo,
} from './spectral-classify';

type ClassRow = [number, number][];

/** One quantity tabulated per class family, white dwarfs aside. */
interface ClassTables {
  byLetter: readonly ClassRow[];
  carbon: ClassRow;
  wolfRayet: ClassRow;
  unknown: number;
}

interface MkAnchor {
  readonly subclass: number;
  readonly teffK: number;
  readonly bc: number;
}

const anchor = (subclass: number, teffK: number, bc: number): MkAnchor => ({ subclass, teffK, bc });

/** Each MK letter's temperature and bolometric correction at its table subclasses, hottest first throughout. */
const MK_ANCHORS: readonly (readonly MkAnchor[])[] = [
  [anchor(0, 50000, -4.9), anchor(5, 42000, -4.4), anchor(9, 34000, -3.3)],     // O
  [anchor(0, 30000, -3.16), anchor(5, 15200, -1.46), anchor(9, 10500, -0.51)],  // B
  [anchor(0, 9790, -0.30), anchor(5, 8180, -0.15), anchor(9, 7600, -0.10)],     // A
  [anchor(0, 7300, -0.09), anchor(5, 6650, -0.14), anchor(9, 6050, -0.16)],     // F
  [anchor(0, 5940, -0.18), anchor(5, 5560, -0.21), anchor(9, 5310, -0.31)],     // G
  [anchor(0, 5150, -0.31), anchor(5, 4410, -0.72), anchor(9, 3900, -1.20)],     // K
  [anchor(0, 3840, -1.38), anchor(5, 3170, -2.73), anchor(9, 2500, -4.10)],     // M
];

const mkRows = (quantity: (a: MkAnchor) => number): ClassRow[] => MK_ANCHORS.map((row) => row.map((a) => [a.subclass, quantity(a)]));

function interpolate(table: ClassRow, key: number): number {
  // Explicit high-end clamp: callers contract for keys in [0, 9] and the
  // tables span [0, 9] inclusive, so any key >= the last bucket boundary
  // is at-or-beyond the table. Returning the last value here is the
  // documented out-of-range behaviour and lets the loop body assume
  // key < k1 on every iteration.
  const last = table[table.length - 1];
  if (key >= last[0]) return last[1];
  for (let i = 1; i < table.length; i++) {
    const [k0, v0] = table[i - 1];
    const [k1, v1] = table[i];
    if (key <= k1) {
      const t = (key - k0) / (k1 - k0);
      return v0 + (v1 - v0) * t;
    }
  }
  return last[1];
}

function fromClassTables(
  t: ClassTables, info: Exclude<SpectralInfo, { kind: 'white-dwarf' }>,
): number {
  switch (info.kind) {
    case 'mk': return interpolate(t.byLetter[info.letter], info.subclass ?? DEFAULT_SUBCLASS);
    case 'carbon': return interpolate(t.carbon, info.subclass ?? DEFAULT_SUBCLASS);
    case 'wolf-rayet': return interpolate(t.wolfRayet, info.subclass ?? DEFAULT_SUBCLASS);
    case 'unknown': return t.unknown;
  }
}

// Effective temperature (Kelvin) by spectral class + subclass for main-sequence
// stars. Giants and supergiants of the same letter+digit run ~10-15% cooler;
// the physical-radius calculation rides mostly on the *relative* scaling, so
// the MS table is close enough. White dwarfs use a separate formula.
//
// Wolf-Rayet: one shared WN/WC ramp by ionization subclass.
// Hamann 2006 (/data/papers/index.md#hamann2006) Table 2 gives WN2 141 kK,
// WN5 63 kK and WN8 45 kK; the ramp yields 114, 75 and 51.75 kK there, and
// which to adopt is an open decision
// (/docs/science-stellar-modelling.md#physical-radius). Sander 2012
// (/data/papers/index.md#sander2012) Table 6 puts WC4 at ~117 kK
// and WC9 at ~44 kK; the ramp meets it only at WC9 and runs 8–29 kK under it
// for WC4–WC8.
const T_TABLES: ClassTables = {
  byLetter: mkRows(({ teffK }) => teffK),
  carbon: [[0, 4000], [5, 3000], [9, 2500]],          // C/S/N/R (cool carbon) — rough
  wolfRayet: [[0, 140000], [5, 75000], [9, 44000]],
  unknown: 5000,                                      // neutral default
};

export function tempKelvin(info: SpectralInfo): number {
  if (info.kind === 'white-dwarf') {
    // WD temperature index N = 50400 / T_eff (Sion 1983
    // (/data/papers/index.md#sion)), so T_eff ≈ 50400 / N for N=1..9.
    const n = Math.max(1, info.wdSubclass ?? DEFAULT_SUBCLASS);
    return 50400 / n;
  }
  return fromClassTables(T_TABLES, info);
}

/** Intrinsic (extinction-free) B−V from a parsed spectral class — the
 *  build-side tier-4/5/6 colour bake. White dwarfs / class stars route
 *  their `tempKelvin` through Ballesteros 2012
 *  (/data/papers/index.md#ballesteros2012); an unknown class falls to
 *  `SOLAR_BV_FALLBACK` rather than `tempKelvin`'s neutral 5000 K row (a
 *  yellow-white default that would misrepresent an unknown star as solar).
 *  Shared by the main-catalog read (`stars-parse.ts`) and companion
 *  promotion (`companionCi`): the shipped shader routing is
 *  two-tier (`iTeffApsis > 0 ? Ballesteros(iTeffApsis) : iCi`), so a
 *  no-Apsis star's class colour has to be baked into `ci` here. The
 *  result is intrinsic and must NOT be de-reddened. */
export function spectralClassCi(info: SpectralInfo): number {
  if (!spectralClassColorIsDerivable(info)) return SOLAR_BV_FALLBACK;
  return ballesterosBvFromTeff(tempKelvin(info));
}

/** True when `spectralClassCi` derives a real class colour rather than
 *  returning `SOLAR_BV_FALLBACK`. Callers counting the tier-4/5 bake
 *  (`ciSpectralDerived`) gate on this instead of comparing the returned
 *  B−V to the fallback value, which a class landing exactly on 0.65 would
 *  miscount. */
export function spectralClassColorIsDerivable(info: SpectralInfo): boolean {
  return info.kind !== 'unknown';
}

// Bolometric correction by spectral class + subclass. Mostly negligible for
// solar-type stars; large negatives for O/B (lots of UV) and M (lots of IR).
const BC_TABLES: ClassTables = {
  byLetter: mkRows(({ bc }) => bc),
  carbon: [[0, -2.00], [5, -3.00], [9, -4.00]],
  wolfRayet: [[0, -6.0], [5, -4.0], [9, -2.7]],
  unknown: 0,
};

const BC_BY_TEFF = MK_ANCHORS.flat();

/** The bolometric correction of the MK class a temperature falls in, for a star whose own class has no usable one. */
export function boloCorrAtTeff(teffK: number): number {
  const i = BC_BY_TEFF.findIndex((a) => a.teffK <= teffK);
  if (i === 0) return BC_BY_TEFF[0].bc;
  if (i === -1) return BC_BY_TEFF[BC_BY_TEFF.length - 1].bc;
  const [hot, cool] = [BC_BY_TEFF[i - 1], BC_BY_TEFF[i]];
  return cool.bc + (hot.bc - cool.bc) * ((teffK - cool.teffK) / (hot.teffK - cool.teffK));
}

export function boloCorr(info: SpectralInfo): number {
  if (info.kind === 'white-dwarf') {
    // WDs have large BCs that depend strongly on T; a single value is a lie
    // but good enough for display sizing. Hot DA ≈ -2, cool ≈ 0.
    const T = tempKelvin(info);
    if (T > 30000) return -2.5;
    if (T > 15000) return -1.0;
    if (T > 8000) return -0.2;
    return 0.3;
  }
  return fromClassTables(BC_TABLES, info);
}

const T_SUN = 5778;
const MBOL_SUN = 4.74;

// Sanity window for a measured Apsis Teff feeding the radius chain —
// values outside it are pipeline artifacts (gspphot non-convergence),
// not stars, and fall through to the class table.
export const APSIS_TEFF_MIN_K = 2000;
export const APSIS_TEFF_MAX_K = 60000;

export const APSIS_SOLUTIONS = ['gspphot', 'gspspec'] as const;
export type ApsisSolution = (typeof APSIS_SOLUTIONS)[number];

export interface ApsisTeff {
  readonly kelvin: number;
  readonly solution: ApsisSolution;
}

/** The measured Teff the radius chain sizes from, and each solution weighed
 *  before it whose value fell outside the sanity window. */
export interface ApsisTeffResolution {
  readonly teff: ApsisTeff | null;
  readonly outOfWindow: readonly ApsisSolution[];
}

/** Pick the measured Gaia DR3 Apsis Teff for the radius chain:
 *  gspphot first, gspspec fallback (the same preference the runtime
 *  colour routing uses), gated to the physical sanity window. */
export function resolveApsisTeff(apsis: ApsisRow | null | undefined): ApsisTeffResolution {
  const outOfWindow: ApsisSolution[] = [];
  if (!apsis) return { teff: null, outOfWindow };
  const solutions = [['gspphot', apsis.teffGspphot], ['gspspec', apsis.teffGspspec]] as const;
  for (const [solution, kelvin] of solutions) {
    if (kelvin === null) continue;
    if (kelvin > APSIS_TEFF_MIN_K && kelvin < APSIS_TEFF_MAX_K) return { teff: { kelvin, solution }, outOfWindow };
    outOfWindow.push(solution);
  }
  return { teff: null, outOfWindow };
}

export const WHITE_DWARF_RADIUS_R_SUN = 0.013;
export const RADIUS_FLOOR_R_SUN = 0.08;
export const RADIUS_CEILING_R_SUN = 2500;
export const NON_FINITE_LUMINOSITY_RADIUS_R_SUN = 1.0;

export const CLASS_INDEXES = ['stated', 'default', 'unknown-class'] as const;
export type ClassIndex = (typeof CLASS_INDEXES)[number];

export const RADIUS_CLAMPS = ['floor', 'ceiling'] as const;
export type RadiusClamp = (typeof RADIUS_CLAMPS)[number];

/** The radius pass's answer: the radius and the route that produced it. See README.md#the-radius-chain. */
export type RadiusResolution =
  | {
    readonly route: 'white-dwarf';
    readonly rSun: number;
    readonly refusedTeff: ApsisTeff | null;
  }
  | {
    readonly route: 'apsis-teff';
    readonly rSun: number;
    readonly absmag: number;
    readonly teff: ApsisTeff;
    readonly classIndex: ClassIndex;
    readonly clamp: RadiusClamp | null;
  }
  | {
    readonly route: 'published-teff';
    readonly rSun: number;
    readonly absmag: number;
    readonly teffK: number;
    readonly clamp: RadiusClamp | null;
    /** The Apsis Teff it displaces. */
    readonly refusedTeff: ApsisTeff | null;
  }
  | {
    readonly route: 'class-teff';
    readonly rSun: number;
    readonly absmag: number;
    readonly teffK: number;
    readonly classIndex: ClassIndex;
    readonly clamp: RadiusClamp | null;
    /** A Wolf-Rayet's: it keeps its own Teff ramp. */
    readonly refusedTeff: ApsisTeff | null;
  }
  | {
    readonly route: 'non-finite-luminosity';
    readonly rSun: number;
    readonly absmag: number;
  };

export type PublishedTeffRadius = Extract<RadiusResolution, { readonly route: 'published-teff' }>;
/** Any radius no published temperature sized. */
export type UnpublishedRadius = Exclude<RadiusResolution, PublishedTeffRadius>;

function classIndex(info: Exclude<SpectralInfo, { kind: 'white-dwarf' }>): ClassIndex {
  return info.kind === 'unknown' ? 'unknown-class' : info.subclass === null ? 'default' : 'stated';
}

/** Stefan-Boltzmann, clamped to the empirical stellar range; null where no float holds the luminosity. */
function radiusOf(absmag: number, bc: number, teffK: number): { readonly rSun: number; readonly clamp: RadiusClamp | null } | null {
  const L = Math.pow(10, (MBOL_SUN - (absmag + bc)) / 2.5); // L/L☉
  if (!Number.isFinite(L) || L <= 0) return null;
  const R = Math.sqrt(L) * (T_SUN / teffK) * (T_SUN / teffK);
  // Red dwarfs bottom around 0.08 R☉, extreme supergiants top around
  // ~2000 R☉. Beyond these is bad catalog data.
  if (R < RADIUS_FLOOR_R_SUN) return { rSun: RADIUS_FLOOR_R_SUN, clamp: 'floor' };
  if (R > RADIUS_CEILING_R_SUN) return { rSun: RADIUS_CEILING_R_SUN, clamp: 'ceiling' };
  return { rSun: R, clamp: null };
}

const standIn = (absmag: number): UnpublishedRadius => ({ route: 'non-finite-luminosity', rSun: NON_FINITE_LUMINOSITY_RADIUS_R_SUN, absmag });

function publishedTeffRadius(absmag: number, teffK: number, refusedTeff: ApsisTeff | null): RadiusResolution {
  const radius = radiusOf(absmag, boloCorrAtTeff(teffK), teffK);
  return radius === null ? standIn(absmag) : { route: 'published-teff', ...radius, absmag, teffK, refusedTeff };
}

// A published Teff decides alone, whatever the class: README.md#the-radius-chain.
// A measured one replaces the class-table Teff when present; BC stays
// class-table (class-table BC against a measured T still beats class-table
// both). White dwarfs and Wolf-Rayets keep their dedicated treatments —
// gspphot doesn't model either atmosphere, so a published value there is
// the companion's or a misfit.
export function physicalRadius(absmag: number, info: SpectralInfo, publishedTeffK: null, measuredTeff?: ApsisTeff | null): UnpublishedRadius;
export function physicalRadius(absmag: number, info: SpectralInfo, publishedTeffK: number | null, measuredTeff?: ApsisTeff | null): RadiusResolution;
export function physicalRadius(
  absmag: number, info: SpectralInfo, publishedTeffK: number | null, measuredTeff: ApsisTeff | null = null,
): RadiusResolution {
  if (publishedTeffK !== null) return publishedTeffRadius(absmag, publishedTeffK, measuredTeff);
  if (info.kind === 'white-dwarf') {
    // White dwarfs cluster tightly around 0.01 R☉; absmag doesn't translate
    // reliably into a radius for them.
    return { route: 'white-dwarf', rSun: WHITE_DWARF_RADIUS_R_SUN, refusedTeff: measuredTeff };
  }
  const teff = info.kind === 'wolf-rayet' ? null : measuredTeff;
  const T = teff !== null ? teff.kelvin : tempKelvin(info);
  const radius = radiusOf(absmag, boloCorr(info), T);
  if (radius === null) return standIn(absmag);
  return teff !== null
    ? { route: 'apsis-teff', ...radius, absmag, teff, classIndex: classIndex(info) }
    : { route: 'class-teff', ...radius, absmag, teffK: T, classIndex: classIndex(info), refusedTeff: measuredTeff };
}

// Absolute visual magnitude M_V by spectral class + subclass, calibrated
// per luminosity class (Cox 2000 (/data/papers/index.md#cox2000) Sect. 15.3).
// The dwarf row departs from Mamajek 2022 (/data/papers/index.md#mamajek2022)
// — A0V 0.65 against its 0.99, M5V 12.3 against 14.15 — an open decision
// (README.md#the-absolute-magnitude-tables).
const MV_MS_TABLE: readonly ClassRow[] = [
  [[0, -5.8], [5, -5.5], [9, -4.3]],   // O V
  [[0, -4.0], [5, -1.2], [9,  0.4]],   // B V
  [[0,  0.65], [5,  1.9], [9,  2.55]], // A V
  [[0,  2.7], [5,  3.5], [9,  4.3]],   // F V
  [[0,  4.4], [5,  5.1], [9,  5.8]],   // G V
  [[0,  5.9], [5,  7.4], [9,  8.6]],   // K V
  [[0,  8.8], [5, 12.3], [9, 16.0]],   // M V
];

const MV_GIANT_TABLE: readonly ClassRow[] = [
  [[0, -6.3], [5, -5.9], [9, -5.2]],   // O III
  [[0, -5.0], [5, -2.2], [9, -0.5]],   // B III
  [[0, -0.3], [5,  0.6], [9,  1.0]],   // A III
  [[0,  1.1], [5,  1.4], [9,  1.2]],   // F III
  [[0,  1.0], [5,  0.9], [9,  0.8]],   // G III
  [[0,  0.7], [5, -0.2], [9, -0.4]],   // K III
  [[0, -0.4], [5, -0.8], [9, -1.0]],   // M III
];

// Supergiant M_V is roughly spectral-class-independent in V; one
// constant per luminosity class is within the calibration scatter.
const MV_BY_SUPERGIANT_LUMCLASS: Record<5 | 6 | 7 | 8 | 9, number> = {
  5: -2.3,   // II
  6: -4.5,   // Ib
  7: -6.0,   // Iab
  8: -7.5,   // Ia
  9: -8.8,   // Ia+/0
};

const MV_SUBDWARF_OFFSET = 1.5;

function mkAbsmag(letter: MkLetter, subclass: number, lumClass: MkLumClass | null): number {
  const mvMs = interpolate(MV_MS_TABLE[letter], subclass);
  switch (lumClass) {
    case 1: return mvMs + MV_SUBDWARF_OFFSET;                         // VI/sd
    case 3: return (mvMs + interpolate(MV_GIANT_TABLE[letter], subclass)) / 2;  // IV
    case 4: return interpolate(MV_GIANT_TABLE[letter], subclass);     // III
    case 5: case 6: case 7: case 8: case 9:
      return MV_BY_SUPERGIANT_LUMCLASS[lumClass];
    default: return mvMs;                                             // V or unknown → MS
  }
}

/** Absolute visual magnitude from a parsed MK type. Companion promotion
 *  uses this when a promoted secondary's photometry is inherited from
 *  the system primary and no WDS Δmag exists to impute from — the
 *  per-component spectral type is then the only honest brightness
 *  signal. Returns null for white dwarfs, carbon/WR stars, and the
 *  unknown class, where a single M_V calibration would be fiction. */
export function absmagFromSpectral(info: SpectralInfo): number | null {
  return info.kind === 'mk'
    ? mkAbsmag(info.letter, info.subclass ?? DEFAULT_SUBCLASS, info.lumClass)
    : null;
}

/** Piecewise-linear inverse of an anchor table: value → key. Assumes the
 *  table's values are monotonically increasing (MV_MS_TABLE is, O0 → M9);
 *  clamps to the end keys outside the span. */
function inverseInterpolate(table: ClassRow, value: number): number {
  if (value <= table[0][1]) return table[0][0];
  for (let i = 1; i < table.length; i++) {
    const [k0, v0] = table[i - 1];
    const [k1, v1] = table[i];
    if (value <= v1) return k0 + ((k1 - k0) * (value - v0)) / (v1 - v0);
  }
  return table[table.length - 1][0];
}

/** Main-sequence MK type from an absolute visual magnitude — the inverse
 *  of `absmagFromSpectral`'s MS branch. The input M_V must be intrinsic
 *  (de-extincted): the MV_MS_TABLE calibration is. Clamped to the table's
 *  [O0, M9] span; lumClass is always V (2). Wrong for evolved
 *  companions, but strictly less wrong than the alternative it replaces
 *  (wearing the system primary's type) — curated overrides and measured
 *  per-component types take precedence upstream. */
export function spectralFromAbsmag(mv: number): SpectralInfo & { kind: 'mk'; subclass: number } {
  const last = (MV_MS_TABLE.length - 1) as MkLetter;
  let letter = last;
  for (let c = 0; c < last; c++) {
    const row = MV_MS_TABLE[c];
    if (mv <= row[row.length - 1][1]) {
      letter = c as MkLetter;
      break;
    }
  }
  return {
    kind: 'mk',
    letter,
    subclass: inverseInterpolate(MV_MS_TABLE[letter], mv),
    lumClass: LUM_CLASS_MAIN_SEQUENCE,
  };
}
