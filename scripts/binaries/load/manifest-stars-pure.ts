// The membership manifest as Stages 2-3 read it: each HIP's derived Gaia source, every record placed by the owned position sources, and each record's V/70A trigonometric parallax. See README.md#the-manifest.

import { directionAtEpoch, raDecFromUnitVector } from '../../../src/astro-core/equatorial-basis';
import { resolveDirection, type DirectionLookups } from '../../catalog/distance/direction-cascade';
import type { MeasuredParallax } from '../../catalog/cited-parallax';
import { lookupGlieseOwnRow, type GlieseIndex, type GlieseRow, type V70aAstrometry } from '../../catalog/gliese-parse-pure';
import type { ManifestRecord } from '../../catalog/membership/membership-manifest-tsv';
import type { MatchStar } from '../resolve/position-match-pure';
import { WDS_PRECISE_COORD_EPOCH } from '../sky-geometry-pure';

export interface ManifestStar extends MatchStar {
  readonly gaia: string | null;
  /** The position's source states a proper motion: `position_pm`, else `position_nopm`. */
  readonly hasPm: boolean;
}

/** A record's V/70A row where it states a trigonometric parallax: what the Gliese route reads. */
export interface GlieseMeasurement {
  readonly parallax: MeasuredParallax;
  readonly astrometryB1950: V70aAstrometry | null;
  readonly ref: GlieseRow['ref'];
}

/** A record's HD, keyed where the record is found: null where it carries none. */
export interface ManifestHds {
  readonly bySource: ReadonlyMap<string, number | null>;
  /** Only the records binding no Gaia source: a HIP whose record binds one names that star. */
  readonly bySourcelessHip: ReadonlyMap<number, number | null>;
}

export interface ManifestIndex {
  readonly hipToGaia: ReadonlyMap<number, string>;
  readonly hds: ManifestHds;
  readonly stars: readonly ManifestStar[];
  readonly hipToGliese: ReadonlyMap<number, GlieseMeasurement>;
  readonly srcToGliese: ReadonlyMap<string, GlieseMeasurement>;
}

/** The astrometry request's run of Stage 2: a step may not read the manifest
 *  (/scripts/pipeline/README.md#loops-through-committed-files). */
export const WITHHELD_MANIFEST: ManifestIndex = Object.freeze({
  hipToGaia: new Map(), hds: { bySource: new Map(), bySourcelessHip: new Map() }, stars: Object.freeze([]),
  hipToGliese: new Map(), srcToGliese: new Map(),
});

export type ManifestPositionSources = Pick<DirectionLookups, 'gaiaAstrometry' | 'hip2' | 'nss' | 'tycho2'>;

/** The V/70A row measuring the record's own star (`lookupGlieseOwnRow`); an estimated parallax is none. */
function glieseMeasurement(row: GlieseRow | null): GlieseMeasurement | null {
  if (row === null || row.parallax === null || !row.parallax.trigonometric) return null;
  return { parallax: { mas: row.parallax.mas, errMas: row.parallax.errMas }, astrometryB1950: row.astrometryB1950, ref: row.ref };
}

/** A record no source places takes no part in the match. A HIP or a Gaia source on two records throws. */
export function buildManifestIndex(
  records: Iterable<Pick<ManifestRecord, 'hip' | 'tyc' | 'gaiaSourceId' | 'gl' | 'hd'>>, sources: ManifestPositionSources,
  gliese: GlieseIndex,
): ManifestIndex {
  const lookups: DirectionLookups = { ...sources, cns5: new Map() };
  const hipToGaia = new Map<number, string>();
  const hdBySource = new Map<string, number | null>();
  const hdBySourcelessHip = new Map<number, number | null>();
  const hipToGliese = new Map<number, GlieseMeasurement>();
  const srcToGliese = new Map<string, GlieseMeasurement>();
  const seenHips = new Set<number>();
  const seenSources = new Set<string>();
  const stars: ManifestStar[] = [];
  for (const r of records) {
    const v70a = glieseMeasurement(lookupGlieseOwnRow(gliese, r.gl));
    if (r.hip !== null) {
      if (seenHips.has(r.hip)) throw new Error(`membership manifest: HIP ${r.hip} on two records`);
      seenHips.add(r.hip);
      if (r.gaiaSourceId !== null) hipToGaia.set(r.hip, r.gaiaSourceId);
      else hdBySourcelessHip.set(r.hip, r.hd);
      if (v70a !== null) hipToGliese.set(r.hip, v70a);
    }
    if (r.gaiaSourceId !== null) {
      if (seenSources.has(r.gaiaSourceId)) throw new Error(`membership manifest: source ${r.gaiaSourceId} on two records`);
      seenSources.add(r.gaiaSourceId);
      hdBySource.set(r.gaiaSourceId, r.hd);
      if (v70a !== null) srcToGliese.set(r.gaiaSourceId, v70a);
    }
    const resolved = resolveDirection(
      { sourceId: r.gaiaSourceId, hip: r.hip, tyc: r.tyc, gl: null, simbad: null, closestCompanionArcsec: null, curated: null }, lookups,
    );
    if (resolved.via === 'none') continue;
    const s = resolved.value;
    const atWds = directionAtEpoch(
      { raDeg: s.srcRaDeg, decDeg: s.srcDecDeg }, { pmRaMasyr: s.srcPmraMasyr, pmDecMasyr: s.srcPmdecMasyr },
      s.srcEpoch, WDS_PRECISE_COORD_EPOCH,
    );
    const { raDeg, decDeg } = raDecFromUnitVector(atWds);
    stars.push({
      raDeg, decDeg, hip: r.hip, gaia: r.gaiaSourceId, readings: [atWds],
      hasPm: s.srcPmraMasyr !== null && s.srcPmdecMasyr !== null,
    });
  }
  return { hipToGaia, hds: { bySource: hdBySource, bySourcelessHip: hdBySourcelessHip }, stars, hipToGliese, srcToGliese };
}
