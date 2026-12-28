// Post-build distance gate: stars an override layer or system coherence moved far, and stars far from SIMBAD's own
// parallax-derived value. See README.md#post-build-distance-regression-check. Snapshot-pinned by ../../stages/catalog-emission.ts.

import type { SimbadSampleRow } from '../../validate/simbad-sample-parse';
import type { Star } from '../../parse/stars-parse';
import type { DistVia } from '../../../../src/catalog-format/record/catalog-pure';
import { compareCodeUnits } from '../../../../src/astro-core/order-pure';

// Read against the distance the override layers left, before system coherence
// moves the record. Bailer-Jones legitimately re-anchors the low-S/N tail of Gaia parallaxes, so that tier
// is held loosely; every other measured tier is parallax-anchored ground truth
// and a 3× shift signals an override misfire. Tiers absent here (curated,
// none, and the two override layers themselves) are not checked.
export const SELF_CONSISTENCY_THRESHOLDS: Readonly<Partial<Record<DistVia, number>>> = {
  gaia_dr3_inversion: Math.log10(30),
  hip2_parallax: Math.log10(3),
  cns5_plx: Math.log10(3),
  gliese_plx: Math.log10(3),
  simbad_plx: Math.log10(3),
  pair_member_parallax: Math.log10(3),
  gliese_photometric_plx: Math.log10(3),
};

export const SIMBAD_DISTANCE_THRESHOLD = Math.log10(5);

export const COHERENCE_MOVE_THRESHOLD = Math.log10(3);

/** Where the walk left a record system coherence moved, and the pair row it moved onto. */
export interface CoherenceMove {
  readonly fromPc: number;
  readonly row: string;
}

/** By origin key. */
export type CoherenceMoves = ReadonlyMap<string, CoherenceMove>;

export interface SimbadDistanceEntry {
  simbadOid: number;
  simbadMainId: string;
  distancePc: number;
}

// `reason` is a hand-edited rationale carried in the committed snapshot —
// "ρ Cas yellow hypergiant; SIMBAD's 1/π is the noisy Hipparcos value",
// "LMC kinematic snap legitimate", etc. Omitted on fresh detection;
// preserved across UPDATE_SNAPSHOTS=1 refreshes via mergeReasons
// so a refresh never silently drops the rationale a human wrote. Not part
// of the equality check — editing a reason in the snapshot does not fail
// the build.
export interface SelfConsistencyOutlier {
  id: string;          // canonical join key — "gaia:<source_id>" or "hip:<N>"
  plxVia: DistVia;     // the parallax tier whose inversion tripped the threshold
  plxDist: number;     // the cascade's own inversion (pc), pre-override
  layeredDist: number; // where the override layers left it (pc)
  logRatio: number;    // log10(layeredDist / plxDist), rounded to 3 decimals
  reason?: string;
}

export interface SimbadOutlier {
  id: string;
  finalDist: number;        // pc
  simbadDist: number;       // pc
  simbadMainId: string;     // SIMBAD's main_id, surfaced for human eyeballs
  logRatio: number;
  reason?: string;
}

export interface CoherenceOutlier {
  id: string;
  row: string;         // the multiples.tsv row whose distance it took
  layeredDist: number; // where the override layers left it (pc)
  finalDist: number;
  logRatio: number;
  reason?: string;
}

export interface RegressionReport {
  selfConsistency: SelfConsistencyOutlier[];
  coherence: CoherenceOutlier[];
  simbad: SimbadOutlier[];
}

/** Stable identifier used as the snapshot join key. Gaia DR3 source_id
 *  wins where present (more reliable than HIP for the Gaia bulk); HIP is the
 *  fallback. Returns null when the star carries neither. */
export function starKey(star: Pick<Star, 'gaiaSourceId' | 'hip'>): string | null {
  if (star.gaiaSourceId) return `gaia:${star.gaiaSourceId}`;
  if (star.hip !== null) return `hip:${star.hip}`;
  return null;
}

/** Positions are in pc from Sol; the pipeline's final distance is the
 *  Euclidean magnitude. */
export function finalDistance(star: Pick<Star, 'x' | 'y' | 'z'>): number {
  return Math.hypot(star.x, star.y, star.z);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Detect the self-consistency outlier for one star, or null if the row's
 *  tier has no threshold opinion, is missing inputs, or sits within
 *  tolerance. */
export function detectSelfConsistencyOutlier(
  star: Star, moves: CoherenceMoves,
): SelfConsistencyOutlier | null {
  const plxVia = star.plxVia;
  if (plxVia === null) return null;
  const threshold = SELF_CONSISTENCY_THRESHOLDS[plxVia];
  if (threshold === undefined) return null;
  if (star.plxDistPc === null || star.plxDistPc <= 0) return null;
  const id = starKey(star);
  if (!id) return null;
  const layered = moves.get(star.originKey)?.fromPc ?? finalDistance(star);
  if (layered <= 0) return null;
  const logRatio = Math.log10(layered / star.plxDistPc);
  if (Math.abs(logRatio) <= threshold) return null;
  return {
    id,
    plxVia,
    plxDist: round3(star.plxDistPc),
    layeredDist: round3(layered),
    logRatio: round3(logRatio),
  };
}

/** Null for a record coherence left alone, or moved within tolerance. */
export function detectCoherenceOutlier(star: Star, moves: CoherenceMoves): CoherenceOutlier | null {
  const move = moves.get(star.originKey);
  if (move === undefined) return null;
  const final = finalDistance(star);
  const logRatio = Math.log10(final / move.fromPc);
  if (Math.abs(logRatio) <= COHERENCE_MOVE_THRESHOLD) return null;
  const id = starKey(star);
  if (id === null) throw new Error(`distance-regression: ${star.originKey} was moved onto ${move.row} and carries no Gaia source or HIP`);
  return { id, row: move.row, layeredDist: round3(move.fromPc), finalDist: round3(final), logRatio: round3(logRatio) };
}

/** Detect the SIMBAD-anchored outlier for one star, or null if it isn't
 *  in the sample / its SIMBAD row lacks a usable distance / it sits within
 *  tolerance / its distance came from SIMBAD in the first place. */
export function detectSimbadOutlier(
  star: Star,
  simbadSample: ReadonlyMap<string, SimbadDistanceEntry>,
): SimbadOutlier | null {
  // Validation independence (/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers): a distance the SIMBAD tier supplied would
  // be checked against the parallax it was derived from, so its residual is
  // zero by construction and reports agreement that was never measured.
  if (star.distVia === 'simbad_plx') return null;
  const id = starKey(star);
  if (!id) return null;
  const entry = simbadSample.get(id);
  if (!entry || entry.distancePc <= 0) return null;
  const final = finalDistance(star);
  if (final <= 0) return null;
  const logRatio = Math.log10(final / entry.distancePc);
  if (Math.abs(logRatio) <= SIMBAD_DISTANCE_THRESHOLD) return null;
  return {
    id,
    finalDist: round3(final),
    simbadDist: round3(entry.distancePc),
    simbadMainId: entry.simbadMainId,
    logRatio: round3(logRatio),
  };
}

/** Sorted by id within each section, for stable snapshot diffs. */
export function buildRegressionReport(
  stars: readonly Star[],
  simbadSample: ReadonlyMap<string, SimbadDistanceEntry>,
  moves: CoherenceMoves,
): RegressionReport {
  const section = <T extends { id: string }>(detect: (star: Star) => T | null): T[] => (
    stars.flatMap((star) => detect(star) ?? []).sort((a, b) => compareCodeUnits(a.id, b.id))
  );
  return {
    selfConsistency: section((star) => detectSelfConsistencyOutlier(star, moves)),
    coherence: section((star) => detectCoherenceOutlier(star, moves)),
    simbad: section((star) => detectSimbadOutlier(star, simbadSample)),
  };
}

/** Each row may contribute up to two entries (gaia:N and hip:N) when both
 *  identifiers are present, so star-side lookup can succeed via either key.
 *  Rows with no usable distance are skipped. */
export function simbadSampleDistances(
  rows: readonly SimbadSampleRow[],
): Map<string, SimbadDistanceEntry> {
  const out = new Map<string, SimbadDistanceEntry>();
  for (const row of rows) {
    if (row.distancePc === null || row.distancePc <= 0) continue;
    const entry: SimbadDistanceEntry = {
      simbadOid: row.simbadOid,
      simbadMainId: row.simbadMainId,
      distancePc: row.distancePc,
    };
    if (row.gaiaSourceId) out.set(`gaia:${row.gaiaSourceId}`, entry);
    if (row.hip !== null) out.set(`hip:${row.hip}`, entry);
  }
  return out;
}

export const REPORT_SECTIONS = ['selfConsistency', 'coherence', 'simbad'] as const satisfies readonly (keyof RegressionReport)[];
type Section = (typeof REPORT_SECTIONS)[number];
type Outlier = RegressionReport[Section][number];

export type OutlierDiff = { readonly section: Section } & (
  | { status: 'unchanged' | 'removed'; id: string }
  | { status: 'added'; outlier: Outlier }
  | { status: 'changed'; id: string; expected: Outlier; actual: Outlier }
);

/** Equality on data fields only — `reason` is hand-edited metadata and
 *  varying it must not flip a snapshot from match to changed. */
function outliersEqual(a: Outlier, b: Outlier): boolean {
  const { reason: _ra, ...aRest } = a;
  const { reason: _rb, ...bRest } = b;
  return JSON.stringify(aRest) === JSON.stringify(bRest);
}

function diffSection(section: Section, expected: readonly Outlier[], actual: readonly Outlier[]): OutlierDiff[] {
  const actualById = new Map(actual.map((o) => [o.id, o]));
  const expectedIds = new Set(expected.map((o) => o.id));
  return [
    ...expected.map((exp): OutlierDiff => {
      const act = actualById.get(exp.id);
      if (act === undefined) return { section, status: 'removed', id: exp.id };
      return outliersEqual(exp, act) ? { section, status: 'unchanged', id: exp.id } : { section, status: 'changed', id: exp.id, expected: exp, actual: act };
    }),
    ...actual.filter((o) => !expectedIds.has(o.id)).map((outlier): OutlierDiff => ({ section, status: 'added', outlier })),
  ];
}

function withReasons<T extends Outlier>(expected: readonly T[], actual: readonly T[]): T[] {
  const reasons = new Map(expected.map((o) => [o.id, o.reason]));
  return actual.map((o) => {
    const reason = reasons.get(o.id);
    return reason ? { ...o, reason } : o;
  });
}

/** Called on UPDATE_SNAPSHOTS=1 refreshes so hand-edited rationales
 *  survive an explicit rebaseline; a new outlier lands without one, for the
 *  committing human to fill in. */
export function mergeReasonsFromSnapshot(
  expected: RegressionReport,
  actual: RegressionReport,
): RegressionReport {
  return {
    selfConsistency: withReasons(expected.selfConsistency, actual.selfConsistency),
    coherence: withReasons(expected.coherence, actual.coherence),
    simbad: withReasons(expected.simbad, actual.simbad),
  };
}

export function compareRegressionReports(
  expected: RegressionReport,
  actual: RegressionReport,
): OutlierDiff[] {
  return REPORT_SECTIONS.flatMap((section) => diffSection(section, expected[section], actual[section]));
}

/** Mismatches (added / removed / changed) surface first; the unchanged tail
 *  is summarised as a count. */
export function formatRegressionDiff(diff: readonly OutlierDiff[]): string {
  const drift = diff.filter((d) => d.status !== 'unchanged');
  const unchanged = REPORT_SECTIONS.map((section) => (
    `${section}=${diff.filter((d) => d.section === section && d.status === 'unchanged').length}`
  )).join(', ');
  if (drift.length === 0) return `distance-regression: snapshot match (${unchanged})`;
  const lines = [`distance-regression: ${drift.length} change(s) vs snapshot (unchanged ${unchanged})`];
  for (const d of drift) {
    if (d.status === 'added') {
      lines.push(`  +${d.section} ${d.outlier.id}  ${formatOutlier(d.outlier)}`);
    } else if (d.status === 'removed') {
      lines.push(`  -${d.section} ${d.id}`);
    } else if (d.status === 'changed') {
      lines.push(
        `  ~${d.section} ${d.id}` +
          `\n      expected: ${formatOutlier(d.expected)}` +
          `\n      actual:   ${formatOutlier(d.actual)}`,
      );
    }
  }
  return lines.join('\n');
}

function formatOutlier(o: Outlier): string {
  if ('plxDist' in o) return `plx_via=${o.plxVia} plx=${o.plxDist}pc layered=${o.layeredDist}pc logRatio=${o.logRatio}`;
  if ('row' in o) return `layered=${o.layeredDist}pc final=${o.finalDist}pc (${o.row}) logRatio=${o.logRatio}`;
  return `final=${o.finalDist}pc simbad=${o.simbadDist}pc (${o.simbadMainId}) logRatio=${o.logRatio}`;
}
