// The membership manifest as Stages 2-3 read it: each HIP's derived Gaia source, every record placed by the owned position sources, and each record's TYC and GJ. See README.md#the-manifest.

import { raDecFromUnitVector } from '../../../src/astro-core/equatorial-basis';
import { positionOnMotion, resolveStar, type ResolvedProperMotion, type StarSources } from '../../catalog/distance/space-motion';
import { heldWhereMeasured, positionAt, type MeasuredPosition, type Placed } from '../../catalog/measured-position/measured-position-pure';
import { gaiaPosition } from '../../catalog/measured-position/source-positions-pure';
import type { ManifestRecord } from '../../catalog/membership/membership-manifest-tsv';
import type { MatchStar } from '../resolve/position-match-pure';
import { WDS_PRECISE_COORD_EPOCH } from '../sky-geometry-pure';
import type { UnitVector } from '../../../src/astro-core/equatorial-basis';

export interface ManifestStar extends MatchStar {
  readonly gaia: string | null;
  readonly gMag: number | null;
  /** Where it was measured, on the motion it ships with. */
  readonly position: MeasuredPosition;
  /** At the WDS epoch. */
  readonly direction: UnitVector;
  /** Carried to the WDS epoch on the motion it ships with (`position_pm`), or held where it was measured (`position_nopm`). */
  readonly placedBy: Placed['by'];
}

/** What the designation-keyed tiers look a record up by. */
export interface Designations {
  readonly tyc: string | null;
  readonly gl: string | null;
}

export interface ManifestDesignations {
  readonly bySource: ReadonlyMap<string, Designations>;
  readonly byHip: ReadonlyMap<number, Designations>;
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
  /** Each bound source whose Gaia fit states no motion, to the one its record ships on: README.md#the-motion-of-a-motionless-source */
  readonly motionless: ReadonlyMap<string, ResolvedProperMotion>;
  readonly hips: ReadonlySet<number>;
  /** Only the records carrying either. */
  readonly designations: ManifestDesignations;
}

/** The astrometry request's run of Stage 2: a step may not read the manifest
 *  (/scripts/pipeline/README.md#loops-through-committed-files). */
export const WITHHELD_MANIFEST: ManifestIndex = Object.freeze({
  hipToGaia: new Map(), hds: { bySource: new Map(), bySourcelessHip: new Map() }, stars: Object.freeze([]), motionless: new Map(), hips: new Set<number>(),
  designations: { bySource: new Map(), byHip: new Map() },
});

/** A record no source places, or only CNS5 or SIMBAD does, takes no part in the match. A HIP or a Gaia source on two records throws. */
export function buildManifestIndex(
  records: Iterable<Pick<ManifestRecord, 'hip' | 'tyc' | 'gaiaSourceId' | 'gl' | 'hd'>>, sources: StarSources,
): ManifestIndex {
  const hipToGaia = new Map<number, string>();
  const hdBySource = new Map<string, number | null>();
  const hdBySourcelessHip = new Map<number, number | null>();
  const designationsBySource = new Map<string, Designations>();
  const designationsByHip = new Map<number, Designations>();
  const seenHips = new Set<number>();
  const seenSources = new Set<string>();
  const stars: ManifestStar[] = [];
  const motionless = new Map<string, ResolvedProperMotion>();
  for (const r of records) {
    const designations = r.tyc === null && r.gl === null ? null : { tyc: r.tyc, gl: r.gl };
    if (r.hip !== null) {
      if (seenHips.has(r.hip)) throw new Error(`membership manifest: HIP ${r.hip} on two records`);
      seenHips.add(r.hip);
      if (r.gaiaSourceId !== null) hipToGaia.set(r.hip, r.gaiaSourceId);
      else hdBySourcelessHip.set(r.hip, r.hd);
      if (designations !== null) designationsByHip.set(r.hip, designations);
    }
    if (r.gaiaSourceId !== null) {
      if (seenSources.has(r.gaiaSourceId)) throw new Error(`membership manifest: source ${r.gaiaSourceId} on two records`);
      seenSources.add(r.gaiaSourceId);
      hdBySource.set(r.gaiaSourceId, r.hd);
      if (designations !== null) designationsBySource.set(r.gaiaSourceId, designations);
    }
    const star = resolveStar({ sourceId: r.gaiaSourceId, hip: r.hip, tyc: r.tyc, gl: r.gl }, null, sources);
    if (star !== null && star.gaia !== null && gaiaPosition(star.gaia).motion === null) motionless.set(r.gaiaSourceId!, star.pm);
    if (star === null || star.direction.via === 'cns5' || star.direction.via === 'simbad') continue;
    const position = positionOnMotion(star.direction.value.position, star.pm);
    const { direction, by } = heldWhereMeasured(positionAt(position, WDS_PRECISE_COORD_EPOCH));
    stars.push({ ...raDecFromUnitVector(direction), hip: r.hip, gaia: r.gaiaSourceId, gMag: star.gaia?.gMag ?? null, position, direction, readings: [direction], placedBy: by });
  }
  return {
    hipToGaia, hds: { bySource: hdBySource, bySourcelessHip: hdBySourcelessHip }, stars, motionless, hips: seenHips,
    designations: { bySource: designationsBySource, byHip: designationsByHip },
  };
}
