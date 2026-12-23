// Stage 5's tiers for one pair: physical or optical, tagged with the tier that decided. See README.md.

import { gaia5pUnreliable } from '../../catalog/distance/gaia-distrust';
import type { WdsPair } from '../../wds/wds-pure';
import { AU_PER_PC, KM_S_PER_AU_YR } from '../../../src/astro-core/astronomy-constants';
import { designationsOf, type ComponentAstrometry, type MeasuredAstrometry, type PairAstrometry } from '../astrometry/routes-pure';
import { lookupGlieseOwnRow } from '../../catalog/gliese-parse-pure';
import { polarToTangent } from '../../../src/astro-core/equatorial-basis';
import { resolveOwnParallax } from '../../catalog/distance/parallax/parallax-cascade';
import { measuredParallax, type Parallax, type PmAnchor } from '../astrometry/system-anchors-pure';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { onCommonFooting, type CalibratedGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import { ORBIT_VIA_PROPERTIES, type OrbitVia } from '../multiples-record-pure';
import { valueOf, type DecomposedPair, type ResolvedComponent } from '../resolve/components-pure';

const WDS_NOTES_PHYSICAL_CHARS = new Set(['T', 'V', 'Z']);
const WDS_NOTES_OPTICAL_CHARS = new Set(['S', 'U', 'X', 'Y']);

/** The Galactic tidal-disruption limit for field binaries. */
export const SEPARATION_LIMIT_PC = 1.0;
/** A parallax depth gap counts toward 3D separation only past this many σ of the combined error. */
export const RADIAL_SEPARATION_SIGMA = 3.0;
/** The separation gate fires only off an own parallax at least this well measured. */
export const SEPARATION_POE_MIN = 5.0;
export const BOTH_GAIA_PLX_GATE_SIGMA = 3.0;
export const ASYMM_PLX_GATE_SIGMA = 3.0;
export const ESCAPE_VELOCITY_SAFETY_FACTOR = 2.5;
/** Twice Gaia DR3's 1,034-day baseline: a sub-pair this fast averages out of the 5p proper motion. */
export const ESCAPE_GATE_PM_AVERAGING_PERIOD_DAYS = 2.0 * 1034.0;
/** Caps a sub-pair's budget when it states no separation (v_circ → ∞ as r → 0). */
export const ESCAPE_GATE_SUBSYSTEM_FLOOR_SEP_AU = 10.0;
export const ESCAPE_GATE_BUDGET_COLLOCATION_SIGMA = 2.0;
/** Circular speed at 1 AU around 1 M☉: 2π AU/yr. */
export const CIRCULAR_KM_S_1AU_1MSUN = 2.0 * Math.PI * KM_S_PER_AU_YR;
export const CPM_SLIP_MIN_ARCSEC = 10.0;
export const CPM_DRIFT_REJECT_FRACTION = 0.5;
export const CPM_DRIFT_KEEP_FLOOR_ARCSEC = 2.0;
export const MAG_GAP_HEURISTIC_THRESHOLD = 5.0;

const listed = (chars: ReadonlySet<string>): string => [...chars].join(', ');

/** A tag keeps its pair exactly when it is named `_kept`, and rejects it exactly when named `_rejected`. */
type TierProperties<K> = {
  readonly physical: K extends `${string}_kept` ? true : K extends `${string}_rejected` ? false : never;
  readonly description: string;
};

function opticalTiers<const T extends { readonly [K in keyof T]: TierProperties<K> }>(tiers: T): T {
  return tiers;
}

/** Each tag, in the cascade's order, whether it keeps the pair, and its lineage code's description (`../pairs-lineage-pure.ts`). */
export const OPTICAL_VIA_PROPERTIES = opticalTiers({
  curated_rejected: {
    physical: false, description: 'Stage 5 rejected the pair: the literature refutes it, listed in data/binaries/optical_pair_rejections.tsv.',
  },
  wds_notes_kept: {
    physical: true, description: `Stage 5 kept the pair on a WDS note flag marking it physical (${listed(WDS_NOTES_PHYSICAL_CHARS)}).`,
  },
  wds_notes_rejected: {
    physical: false, description: `Stage 5 rejected the pair on a WDS note flag marking it optical (${listed(WDS_NOTES_OPTICAL_CHARS)}).`,
  },
  orbit_kept: { physical: true, description: 'Stage 5 kept the pair because Stage 4 found it an orbit.' },
  sep_limit_rejected: {
    physical: false, description: `Stage 5 rejected the pair: its components sit over ${SEPARATION_LIMIT_PC} pc apart in 3D.`,
  },
  gaia_kept: { physical: true, description: 'Stage 5 kept the pair: both sides have Gaia astrometry, consistent with a bound pair.' },
  gaia_rejected: {
    physical: false, description: 'Stage 5 rejected the pair on both sides\' Gaia parallaxes or its escape-velocity gate.',
  },
  asymm_kept: { physical: true, description: 'Stage 5 kept the pair: one side\'s Gaia parallax agrees with the other\'s HIP2 anchor.' },
  asymm_rejected: {
    physical: false, description: 'Stage 5 rejected the pair: one side\'s Gaia parallax disagrees with the other\'s HIP2 anchor.',
  },
  cpm_baseline_kept: { physical: true, description: 'Stage 5 kept the pair: its WDS separation held still while the primary moved.' },
  cpm_baseline_rejected: {
    physical: false, description: 'Stage 5 rejected the pair: its WDS separation drifted as a background star\'s would.',
  },
  mag_heuristic_kept: { physical: true, description: 'Stage 5 kept the pair on the magnitude-gap backstop, or for want of magnitudes.' },
  mag_heuristic_rejected: {
    physical: false, description: `Stage 5 rejected the pair on the magnitude-gap backstop (|Δmag| > ${MAG_GAP_HEURISTIC_THRESHOLD}).`,
  },
});

export type OpticalVia = keyof typeof OPTICAL_VIA_PROPERTIES;
export type KeptVia = Extract<OpticalVia, `${string}_kept`>;
export type RejectedVia = Extract<OpticalVia, `${string}_rejected`>;
export const OPTICAL_VIA = Object.keys(OPTICAL_VIA_PROPERTIES) as readonly OpticalVia[];
export const isRejectedVia = (via: OpticalVia): via is RejectedVia => !OPTICAL_VIA_PROPERTIES[via].physical;
export const OPTICAL_KEPT_VIA: readonly KeptVia[] = OPTICAL_VIA.filter((v): v is KeptVia => !isRejectedVia(v));
export const OPTICAL_REJECT_VIA: readonly RejectedVia[] = OPTICAL_VIA.filter(isRejectedVia);

/** A side with no independent parallax, what the CPM tier exists for: one nothing measures, or one that binds no source or HIP and so borrows its place. */
function borrowsItsPlace(c: ResolvedComponent, a: ComponentAstrometry): boolean {
  return a.astrometryVia === 'unresolved' || a.astrometryVia === 'athyg_position' || (c.gaia === null && c.hip === null);
}

type TierVerdict = 'kept' | 'rejected' | null;

export function cpmBaselineVerdict(pair: WdsPair, pmraMasyr: number | null, pmdecMasyr: number | null): TierVerdict {
  const { dateFirst, dateLast, rhoFirst, rhoLast, thetaFirst, thetaLast } = pair;
  if (
    dateFirst === null || dateLast === null || rhoFirst === null || rhoLast === null
    || thetaFirst === null || thetaLast === null || pmraMasyr === null || pmdecMasyr === null
  ) return null;
  const dtYr = dateLast - dateFirst;
  if (dtYr <= 0) return null;
  const predictedSlip = (Math.hypot(pmraMasyr, pmdecMasyr) / 1000.0) * dtYr;
  if (predictedSlip < CPM_SLIP_MIN_ARCSEC) return null;
  const first = polarToTangent(rhoFirst, thetaFirst);
  const last = polarToTangent(rhoLast, thetaLast);
  const observedDrift = Math.hypot(last.eastArcsec - first.eastArcsec, last.northArcsec - first.northArcsec);
  if (observedDrift >= CPM_DRIFT_REJECT_FRACTION * predictedSlip) return 'rejected';
  if (observedDrift <= CPM_DRIFT_KEEP_FLOOR_ARCSEC) return 'kept';
  return null;
}

function gaiaFor(c: ResolvedComponent, indices: IdentifierIndices): CalibratedGaiaRow | null {
  return c.gaia === null ? null : indices.srcToAstrometry.get(c.gaia.value) ?? null;
}

/** README.md#distrusted-gaia-fits: flagged by the catalogue's gate and not refit to an NSS centre of mass. */
export function gaiaFitDistrusted(row: GaiaAstrometryRow, indices: Pick<IdentifierIndices, 'srcToNss'>): boolean {
  return gaia5pUnreliable(row) && !indices.srcToNss.has(row.ref.row);
}

function measuredOffDistrustedGaia(a: MeasuredAstrometry, c: ResolvedComponent, indices: IdentifierIndices): boolean {
  if (a.parallaxVia !== 'gaia_dr3_inversion') return false;
  const row = gaiaFor(c, indices);
  return row === null || gaiaFitDistrusted(row, indices);
}

/** A side's Stage 3 parallax as the system anchor may carry it: one read off a distrusted Gaia fit yields to the star's HIP2 row, else to nothing. */
export function anchorParallax(a: MeasuredAstrometry, c: ResolvedComponent, indices: IdentifierIndices): Parallax | null {
  if (!measuredOffDistrustedGaia(a, c, indices)) return measuredParallax(a);
  const side = sideParallax(c, indices);
  return side.kind === 'measured' ? side.parallax : null;
}

/** The shared parallax order over a side's Gaia row, where one is given, and its own HIP2 row; V/70A's where it is the star's smallest error outright, so it never stands in for a distrusted Gaia fit: README.md#distrusted-gaia-fits */
function directParallax(gaia: CalibratedGaiaRow | null, c: ResolvedComponent, indices: IdentifierIndices) {
  const hip2 = c.hip === null ? null : indices.hipToHip2.get(c.hip.value) ?? null;
  const { gl } = designationsOf(valueOf(c.gaia), valueOf(c.hip), indices.manifestDesignations);
  const best = resolveOwnParallax({ gaia: gaiaFor(c, indices), hip2, gliese: lookupGlieseOwnRow(indices.values.gliese, gl) });
  const res = best?.via === 'gliese_plx' ? best : resolveOwnParallax({ gaia, hip2, gliese: null });
  if (res === null) return null;
  return { parallax: { parallaxMas: res.value.mas, parallaxErrorMas: res.value.errMas }, gaia: res.via === 'gaia_dr3_inversion' ? gaia : null };
}

function hip2Anchor(c: ResolvedComponent, indices: IdentifierIndices): Parallax | null {
  return directParallax(null, c, indices)?.parallax ?? null;
}

/** A side's parallax as a rejection may read it: the shared order over a trusted Gaia fit (`gaia`, its row, where it won) and its HIP2 row; `distrusted` when only a distrusted fit measures it. */
type SideParallax =
  | { readonly kind: 'measured'; readonly parallax: Parallax; readonly gaia: CalibratedGaiaRow | null }
  | { readonly kind: 'distrusted' | 'none' };

function sideParallax(c: ResolvedComponent, indices: IdentifierIndices): SideParallax {
  const gaia = gaiaFor(c, indices);
  const trusted = gaia !== null && !gaiaFitDistrusted(gaia, indices) ? gaia : null;
  const measured = directParallax(trusted, c, indices);
  if (measured !== null) return { kind: 'measured', ...measured };
  return { kind: gaia !== null && gaia.parallaxMas !== null && gaia.parallaxMas > 0.0 ? 'distrusted' : 'none' };
}

/** README.md#comparing-two-gaia-rows: two Gaia sides on their common calibration footing, any other pairing as given. */
function compared(own: Parallax, ownGaia: CalibratedGaiaRow | null, other: Parallax, otherGaia: CalibratedGaiaRow | null): readonly [Parallax, Parallax] {
  return (ownGaia !== null && otherGaia !== null ? onCommonFooting(ownGaia, otherGaia) : null) ?? [own, other];
}

/** 3D separation in AU of two positive parallaxes ρ apart on the sky; the depth gap counts only when significant. */
export function separationAu(ref: Parallax, other: Parallax, rhoArcsec: number | null): number {
  const dRefPc = 1000.0 / ref.parallaxMas;
  const projectedAu = (rhoArcsec ?? 0.0) * dRefPc;
  const sigmaCombined = Math.hypot(ref.parallaxErrorMas ?? 0.0, other.parallaxErrorMas ?? 0.0);
  let radialAu = 0.0;
  if (Math.abs(ref.parallaxMas - other.parallaxMas) > RADIAL_SEPARATION_SIGMA * sigmaCombined) {
    const dOtherPc = 1000.0 / other.parallaxMas;
    radialAu = Math.abs(dOtherPc - dRefPc) * AU_PER_PC;
  }
  return Math.hypot(projectedAu, radialAu);
}

export function separationExceedsLimit(ref: Parallax, other: Parallax, rhoArcsec: number | null): boolean {
  return separationAu(ref, other, rhoArcsec) > SEPARATION_LIMIT_PC * AU_PER_PC;
}

/** Null for a non-positive separation: a collocated pair, treated as bound. */
export function escapeVelocityKmS(mTotalMsun: number, rAu: number): number | null {
  return rAu <= 0.0 ? null : CIRCULAR_KM_S_1AU_1MSUN * Math.sqrt((2.0 * mTotalMsun) / rAu);
}

export function transverseVelocityKmS(dpmMasyr: number, dPc: number): number {
  return KM_S_PER_AU_YR * (dpmMasyr / 1000.0) * dPc;
}

export function pairBeyondSeparationLimit(
  primary: ResolvedComponent, secondary: ResolvedComponent, systemParallax: Parallax | null,
  rhoArcsec: number | null, indices: IdentifierIndices,
): boolean {
  for (const [c, other] of [[primary, secondary], [secondary, primary]] as const) {
    const side = sideParallax(c, indices);
    if (side.kind !== 'measured') continue;
    const otherSide = sideParallax(other, indices);
    if (otherSide.kind === 'distrusted') continue;
    const otherMeasured = otherSide.kind === 'measured' ? otherSide.parallax : systemParallax;
    if (otherMeasured === null) continue;
    const [own, otherPar] = compared(side.parallax, side.gaia, otherMeasured, otherSide.kind === 'measured' ? otherSide.gaia : null);
    if (own.parallaxErrorMas === null || own.parallaxErrorMas <= 0.0) continue;
    if (own.parallaxMas / own.parallaxErrorMas < SEPARATION_POE_MIN) continue;
    if (otherPar.parallaxMas <= 0.0) continue;
    if (separationExceedsLimit(own, otherPar, rhoArcsec)) return true;
  }
  return false;
}

/** Both parallaxes positive: their depth gap plus its 2σ falls inside the tidal limit. */
function positivelyCollocated(p: Parallax, s: Parallax): boolean {
  const dP = 1000.0 / p.parallaxMas;
  const dS = 1000.0 / s.parallaxMas;
  const sigmaP = (1000.0 * (p.parallaxErrorMas ?? 0.0)) / p.parallaxMas ** 2;
  const sigmaS = (1000.0 * (s.parallaxErrorMas ?? 0.0)) / s.parallaxMas ** 2;
  return Math.abs(dP - dS) + ESCAPE_GATE_BUDGET_COLLOCATION_SIGMA * Math.hypot(sigmaP, sigmaS) < SEPARATION_LIMIT_PC;
}

export function bothGaiaVerdict(
  p: CalibratedGaiaRow, s: CalibratedGaiaRow, rhoArcsec: number | null, totalMassMsun: number, orbitalPmBudgetKmS: number,
): TierVerdict {
  const footed = onCommonFooting(p, s);
  if (footed === null) return null;
  const [pPar, sPar] = footed;
  if (pPar.parallaxErrorMas === null || sPar.parallaxErrorMas === null) return null;
  const nonPositive = pPar.parallaxMas <= 0.0 || sPar.parallaxMas <= 0.0;
  const sigmaCombined = Math.hypot(pPar.parallaxErrorMas, sPar.parallaxErrorMas);
  if (Math.abs(pPar.parallaxMas - sPar.parallaxMas) >= BOTH_GAIA_PLX_GATE_SIGMA * sigmaCombined) {
    if (nonPositive || separationExceedsLimit(pPar, sPar, rhoArcsec)) return 'rejected';
  }
  if (nonPositive) return 'kept';
  if (p.pmraMasyr === null || s.pmraMasyr === null || p.pmdecMasyr === null || s.pmdecMasyr === null) return 'kept';
  const dpm = Math.hypot(p.pmraMasyr - s.pmraMasyr, p.pmdecMasyr - s.pmdecMasyr);
  const dPc = 2000.0 / (pPar.parallaxMas + sPar.parallaxMas);
  const vEscape = escapeVelocityKmS(totalMassMsun, separationAu(pPar, sPar, rhoArcsec));
  if (vEscape === null) return 'kept';
  const budget = orbitalPmBudgetKmS > 0.0 && positivelyCollocated(pPar, sPar) ? orbitalPmBudgetKmS : 0.0;
  return transverseVelocityKmS(dpm, dPc) > ESCAPE_VELOCITY_SAFETY_FACTOR * vEscape + budget ? 'rejected' : 'kept';
}

export function asymmGaiaVerdict(gaia: GaiaAstrometryRow, anchor: Parallax, rhoArcsec: number | null): TierVerdict {
  if (gaia.parallaxMas === null || gaia.parallaxErrorMas === null) return null;
  const sigmaCombined = Math.hypot(gaia.parallaxErrorMas, anchor.parallaxErrorMas ?? 0.0);
  if (Math.abs(gaia.parallaxMas - anchor.parallaxMas) < ASYMM_PLX_GATE_SIGMA * sigmaCombined) return 'kept';
  if (gaia.parallaxMas <= 0.0 || anchor.parallaxMas <= 0.0) return 'rejected';
  const own = { parallaxMas: gaia.parallaxMas, parallaxErrorMas: gaia.parallaxErrorMas };
  return separationExceedsLimit(anchor, own, rhoArcsec) ? 'rejected' : 'kept';
}

export interface PairContext {
  readonly orbitVia: OrbitVia;
  readonly astrometry: PairAstrometry;
  readonly systemParallax: Parallax | null;
  readonly systemPm: PmAnchor | null;
  readonly totalMassMsun: number;
  readonly orbitalPmBudgetKmS: number;
  readonly curatedRejection: boolean;
}

/** The tiers in order; the first verdict wins. */
export function classifyPairOptical(p: DecomposedPair, ctx: PairContext, indices: IdentifierIndices): OpticalVia {
  const { pair, primary, secondary } = p;
  if (ctx.curatedRejection) return 'curated_rejected';
  const notes = [...pair.notes.toUpperCase()];
  if (notes.some((ch) => WDS_NOTES_OPTICAL_CHARS.has(ch))) return 'wds_notes_rejected';
  if (notes.some((ch) => WDS_NOTES_PHYSICAL_CHARS.has(ch))) return 'wds_notes_kept';

  if (ORBIT_VIA_PROPERTIES[ctx.orbitVia].hasElements) return 'orbit_kept';

  if (pairBeyondSeparationLimit(primary, secondary, ctx.systemParallax, pair.rhoLast, indices)) return 'sep_limit_rejected';

  const pRow = gaiaFor(primary, indices);
  const sRow = gaiaFor(secondary, indices);
  if (pRow !== null && sRow !== null) {
    const v = bothGaiaVerdict(pRow, sRow, pair.rhoLast, ctx.totalMassMsun, ctx.orbitalPmBudgetKmS);
    const distrusted = gaiaFitDistrusted(pRow, indices) || gaiaFitDistrusted(sRow, indices);
    if (v === 'kept' || (v === 'rejected' && !distrusted)) return `gaia_${v}`;
  }

  const trusted = (row: GaiaAstrometryRow | null) => (row === null || gaiaFitDistrusted(row, indices) ? null : row);
  const pGaia = trusted(pRow);
  const sGaia = trusted(sRow);
  for (const [gaia, saturatedGaia, saturated] of [[sGaia, pGaia, primary], [pGaia, sGaia, secondary]] as const) {
    if (gaia === null || saturatedGaia !== null) continue;
    const anchor = hip2Anchor(saturated, indices);
    if (anchor === null) continue;
    const v = asymmGaiaVerdict(gaia, anchor, pair.rhoLast);
    if (v !== null) return `asymm_${v}`;
  }

  const { primary: pAst, secondary: sAst } = ctx.astrometry;
  if (borrowsItsPlace(secondary, sAst)) {
    let pmra = pAst.astrometryVia === 'unresolved' ? null : pAst.pmraMasyr;
    let pmdec = pAst.astrometryVia === 'unresolved' ? null : pAst.pmdecMasyr;
    if (pmra === null && pmdec === null && ctx.systemPm !== null) ({ pmraMasyr: pmra, pmdecMasyr: pmdec } = ctx.systemPm);
    const v = cpmBaselineVerdict(pair, pmra, pmdec);
    if (v !== null) return `cpm_baseline_${v}`;
  }

  if (pair.magPri !== null && pair.magSec !== null && Math.abs(pair.magPri - pair.magSec) > MAG_GAP_HEURISTIC_THRESHOLD) {
    return 'mag_heuristic_rejected';
  }
  return 'mag_heuristic_kept';
}
