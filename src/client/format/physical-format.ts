// Physical-quantity display formatting shared by the hover and focus
// cards — radii, extents, magnitudes, coarse provenance. See ./README.md.

import { DAYS_PER_JULIAN_YEAR } from '../../astro-core/astronomy-constants';
import { RELIEF_BODIES } from '../../astro-core/baker-constants';
import { apparentMagnitude } from '../../astro-core/perceptual-magnitude';
import { VAR_TYPE_ECLIPSING, VAR_TYPE_ELLIPSOIDAL, hasMeasuredVariability } from '../../catalog-format/record/catalog-pure';
import { fmtDist } from '../ui/distance-util';

const EARTH_RADIUS_KM = RELIEF_BODIES.earth.radiusKm;

/** Thousands-separated integer. Deterministic across locales
 *  (`toLocaleString` varies between environments and breaks golden tests
 *  on a German vitest runner that would render Jupiter as "69.911 km"). */
export function formatThousands(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatKm(km: number): string {
  return formatThousands(km);
}

/** Effective temperature: "9,602 K". */
export function formatKelvin(teff: number): string {
  return `${formatThousands(teff)} K`;
}

/** Stellar radius in solar radii — catalog `physicalRadius` is already
 *  in R☉. Precision widens as the value shrinks so white dwarfs
 *  (~0.01 R☉) stay meaningful. */
export function formatSolarRadii(rSun: number): string {
  const v = rSun >= 10 ? rSun.toFixed(0) : rSun >= 1 ? rSun.toFixed(1) : rSun.toFixed(2);
  return `${v} R☉`;
}

/** Planet radius in Earth radii with the km figure retained in parens:
 *  "11.0 R⊕ (69,911 km)". */
export function formatEarthRadii(radiusKm: number): string {
  const re = radiusKm / EARTH_RADIUS_KM;
  const v = re >= 10 ? re.toFixed(1) : re.toFixed(2);
  return `${v} R⊕ (${formatKm(radiusKm)} km)`;
}

/**
 * Render a major × minor axis pair as "<major> × <minor> <unit>" — one
 * unit suffix, at the end. Local Group semi-axes (~50 pc — ~30 kpc) and
 * cloud semi-axes (~5 pc — ~90 pc) both land in the same `fmtDist`
 * decade tier in practice, so the single suffix reads consistently.
 */
export function formatAxisPair(majorPc: number, minorPc: number): string {
  const minor = fmtDist(minorPc);
  const major = fmtDist(majorPc).replace(/\s+(pc|ly)$/, '');
  return `${major} × ${minor}`;
}

/** Magnitude with an explicit sign so brightness reads at a glance
 *  (negative = naked-eye bright). One decimal. */
export function formatMagnitude(m: number): string {
  return m >= 0 ? `+${m.toFixed(1)}` : m.toFixed(1);
}

/** Display value for the camera-frame apparent-magnitude row. "—" only
 *  when the distance is degenerate (zero / non-finite). */
export function appMagCameraDisplay(absmag: number, dCameraPc: number): string {
  if (!Number.isFinite(dCameraPc) || dCameraPc <= 0) return '—';
  const appMag = apparentMagnitude(absmag, dCameraPc);
  if (!Number.isFinite(appMag)) return '—';
  return formatMagnitude(appMag);
}

/** Planet orbital period in years from the semi-major axis — Kepler's
 *  third law in the Sun-mass system: T(yr) = a(AU)^1.5. For exoplanets
 *  the host-mass term reappears as T = a^1.5/√M; until then every
 *  attached host is Sol-mass so the simple form is exact. */
export function planetPeriodYears(semiMajorAxisAu: number): number {
  return Math.pow(semiMajorAxisAu, 1.5);
}

const PAIR_VARIABLE_LABELS: Readonly<Record<number, string>> = {
  [VAR_TYPE_ECLIPSING]: 'Eclipsing binary',
  [VAR_TYPE_ELLIPSOIDAL]: 'Ellipsoidal variable',
};

// Each row's `below` is the first value its unit does not take.
const PERIOD_UNITS = [
  { unit: 'min', perDay: 24 * 60, below: 60, decimals: 1 },
  { unit: 'h', perDay: 24, below: 24, decimals: 1 },
  { unit: 'd', perDay: 1, below: 10, decimals: 2 },
  { unit: 'd', perDay: 1, below: DAYS_PER_JULIAN_YEAR, decimals: 0 },
  { unit: 'yr', perDay: 1 / DAYS_PER_JULIAN_YEAR, below: Infinity, decimals: 1 },
] as const;

/** "6.8 min", "1.5 h", "2.87 d", "329 d", "27.1 yr". */
export function formatPeriod(periodDays: number): string {
  for (const { unit, perDay, below, decimals } of PERIOD_UNITS) {
    const text = (periodDays * perDay).toFixed(decimals);
    if (Number(text) < below) return `${text} ${unit}`;
  }
  throw new Error(`no unit for a period of ${periodDays} d`);
}

/** Value reads "Period 332 d · Δmag 7.60", then " · with Algol Aa2" where the
 *  eclipsing companion is known; null when the record carries no
 *  period/amplitude (not variable). */
export function formatVariability(
  varType: number,
  periodDays: number,
  amplitudeMag: number,
  eclipsingCompanion: string | null,
): { label: string; value: string } | null {
  if (!hasMeasuredVariability({ periodDays, amplitudeMag })) return null;
  const fine = amplitudeMag.toFixed(3);
  const swing = Number(fine) < 0.01 ? fine : amplitudeMag.toFixed(2);
  return {
    label: PAIR_VARIABLE_LABELS[varType] ?? 'Variable',
    value: `Period ${formatPeriod(periodDays)} · Δmag ${swing}`
      + (eclipsingCompanion === null ? '' : ` · with ${eclipsingCompanion}`),
  };
}

/** Coarse source-catalog provenance inferred from which identity fields
 *  are populated — "Known from: Gaia DR3 · Hipparcos · HD". A synthetic
 *  promoted companion carries no ids by construction — its record was
 *  minted from a WDS measurement, so that IS its provenance. A real
 *  catalog row with no ids at all is an AT-HYG Tycho-2-only star. Rich
 *  per-field provenance is a tier-3 concern. */
export function coarseProvenance(ids: {
  gaiaSourceId?: bigint;
  hip?: number;
  hd?: number;
  gl?: string;
  syntheticCompanion?: boolean;
}): string[] {
  if (ids.syntheticCompanion) return ['WDS'];
  const out: string[] = [];
  if (ids.gaiaSourceId !== undefined && ids.gaiaSourceId !== 0n) out.push('Gaia DR3');
  if (ids.hip !== undefined && ids.hip > 0) out.push('Hipparcos');
  if (ids.hd !== undefined) out.push('HD');
  if (ids.gl) out.push('Gliese');
  return out.length > 0 ? out : ['Tycho-2'];
}
