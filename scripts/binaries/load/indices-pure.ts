// The identifier indices every later stage looks up through, and the magnitude gate on HIP-anchored Gaia bindings.

import type { Hip2AstrometryRow } from '../../catalog/sources/hip2-source';
import type { TycSources } from '../../catalog/parse/gaia-xmatch';
import type { DustDimmedStars } from '../../catalog/parse/gcvs/gcvs-index';
import { magnitudeOutcome } from '../../catalog/membership/binding/binding-gate-pure';
import type { ColumnTable } from '../../util/tsv/table-pure';
import type { ComponentKey } from '../component-tokens-pure';
import type { NssOrbitRow } from './gaia-pure';
import type { MscLookup } from './msc-pure';
import type { CalibratedGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import type { ManifestDesignations, ManifestHds, ManifestIndex } from './manifest-stars-pure';
import type { DirectionLookups } from '../../catalog/distance/direction-cascade';
import { resolveStar, type ResolvedProperMotion, type StarSources } from '../../catalog/distance/space-motion';
import { gaiaPosition } from '../../catalog/measured-position/source-positions-pure';
import type { MatchedEntries } from '../../catalog/photometry/gaia-photometry/star-colour-pure';
import { printedByHip, type PrintedHipValue, type ReferenceComponent } from '../../catalog/photometry/hip-photometry-parse-pure';

export interface RejectedBinding {
  readonly hip: number;
  readonly sourceId: string;
}

/** Hipparcos's own record of a double-star entry, and where Gaia's cross-match places it (../resolve/assignment/README.md). */
export interface HipparcosReference extends ReferenceComponent {
  /** Gaia's HIP cross-match, through the magnitude gate; null where it has none. */
  readonly match: { readonly source: string; readonly arcsec: number } | null;
}

export interface IdentifierIndices {
  readonly hipToGaia: ReadonlyMap<number, string>;
  /** Every HIP whose entry names a reference component. */
  readonly hipparcosReference: ReadonlyMap<number, HipparcosReference>;
  readonly tycToGaia: TycSources;
  /** `matchedEntries`: the Tycho-2 entry of a source whose record names none. */
  readonly matchedTycs: MatchedEntries;
  /** The inverse of `hipToGaia`; a source several HIPs reach keeps the first. */
  readonly srcToHip: ReadonlyMap<string, number>;
  readonly srcToNss: ReadonlyMap<string, NssOrbitRow>;
  readonly srcToAstrometry: ReadonlyMap<string, CalibratedGaiaRow>;
  /** Sources whose Gaia fit is curated out: absent from `srcToAstrometry`, and refused where another catalogue cites it. */
  readonly excludedSources: ReadonlySet<string>;
  readonly hipToHip2: ReadonlyMap<number, Hip2AstrometryRow>;
  /** The membership manifest's derived, gate-passed source per HIP. */
  readonly hipToManifestGaia: ReadonlyMap<number, string>;
  readonly manifestHds: ManifestHds;
  readonly manifestDesignations: ManifestDesignations;
  readonly dustDimmed: DustDimmedStars;
  /** The tables the catalogue's cascades answer from. */
  readonly values: StarSources;
  /** Each source whose Gaia fit states no proper motion, to the motion its star ships on. */
  readonly motionlessSources: ReadonlyMap<string, ResolvedProperMotion>;
  /** The CCDM identifier anchors one multiple system; WDS ids match it for
   *  most systems, which is what the `ccdm_hip` tier keys on. */
  readonly hipToCcdm: ReadonlyMap<number, string>;
  readonly ccdmToHips: ReadonlyMap<string, readonly number[]>;
  /** SIMBAD's per-component sp_type. */
  readonly simbadWdsSpectra: ReadonlyMap<ComponentKey, string>;
  /** Curated MK type, keyed on the raw multiples.tsv comp form. */
  readonly componentSptypeOverrides: ReadonlyMap<ComponentKey, string>;
  readonly xwalkMagRejected: readonly RejectedBinding[];
  readonly msc: MscLookup;
}

/** Gaia's HIP cross-walk, else the membership manifest's derived source. */
export function sourceForHip(hip: number, indices: Pick<IdentifierIndices, 'hipToGaia' | 'hipToManifestGaia'>): string | null {
  return indices.hipToGaia.get(hip) ?? indices.hipToManifestGaia.get(hip) ?? null;
}

export interface CcdmIndex {
  /** Every HIP with a CCDM identifier, in file order. */
  readonly hipToCcdm: ReadonlyMap<number, string>;
  readonly ccdmToHips: ReadonlyMap<string, readonly number[]>;
  /** Rows carrying a HIP, identifier or not: the row band's count. */
  readonly rows: number;
}

export function parseCcdmIndex(table: ColumnTable): CcdmIndex {
  const hipToCcdm = new Map<number, string>();
  const ccdmToHips = new Map<string, number[]>();
  let rows = 0;
  for (const row of table(['HIP', 'CCDM'] as const)) {
    const hip = row.int('HIP');
    if (hip === null) continue;
    rows++;
    const ccdm = row.text('CCDM');
    if (ccdm === null) continue;
    hipToCcdm.set(hip, ccdm);
    const hips = ccdmToHips.get(ccdm);
    if (hips) hips.push(hip);
    else ccdmToHips.set(ccdm, [hip]);
  }
  return { hipToCcdm, ccdmToHips, rows };
}

export interface IndexInputs {
  readonly hip2: ReadonlyMap<number, Hip2AstrometryRow>;
  readonly hipToGaia: ReadonlyMap<number, string>;
  readonly hipMatchArcsec: ReadonlyMap<number, number>;
  readonly hipReferenceComponent: ReadonlyMap<number, ReferenceComponent>;
  readonly hipVMag: ReadonlyMap<number, PrintedHipValue>;
  readonly hipToManifestGaia: ReadonlyMap<number, string>;
  readonly manifestHds: ManifestHds;
  readonly manifestDesignations: ManifestDesignations;
  readonly dustDimmed: DustDimmedStars;
  readonly manifestMotions: ManifestIndex['motionless'];
  /** Every HIP a manifest record carries: a cross-walk naming another source for one is not that star's. */
  readonly manifestHips: ManifestIndex['hips'];
  /** Over the same `hip2`, `srcToNss` and `srcToAstrometry`: `starSources`. */
  readonly values: StarSources;
  readonly tycToGaia: TycSources;
  readonly matchedTycs: IdentifierIndices['matchedTycs'];
  readonly srcToNss: ReadonlyMap<string, NssOrbitRow>;
  readonly srcToAstrometry: ReadonlyMap<string, CalibratedGaiaRow>;
  readonly excludedSources: ReadonlySet<string>;
  readonly ccdm: CcdmIndex;
  readonly simbadWdsSpectra: ReadonlyMap<ComponentKey, string>;
  readonly componentSptypeOverrides: ReadonlyMap<ComponentKey, string>;
  readonly msc: MscLookup;
}

export function nssOrigins(srcToNss: ReadonlyMap<string, NssOrbitRow>): DirectionLookups['nss'] {
  return new Map([...srcToNss].map(([sourceId, row]) => [sourceId, row.origin]));
}

/** README.md#the-motion-of-a-motionless-source */
function starMotions({ srcToAstrometry, manifestMotions, manifestHips, values }: IndexInputs, srcToHip: ReadonlyMap<string, number>): ReadonlyMap<string, ResolvedProperMotion> {
  const out = new Map(manifestMotions);
  for (const [sourceId, row] of srcToAstrometry) {
    if (out.has(sourceId) || gaiaPosition(row).motion !== null) continue;
    const hip = srcToHip.get(sourceId) ?? null;
    const star = resolveStar({ sourceId, hip: hip !== null && manifestHips.has(hip) ? null : hip, tyc: null, gl: null }, null, values);
    if (star === null) throw new Error(`Gaia DR3 ${sourceId}: in the astrometry map, yet no tier places its star`);
    out.set(sourceId, star.pm);
  }
  return out;
}

/** The catalogue a motionless source's motion was borrowed from; `held` where none states one. */
export const MOTIONLESS_OUTCOMES = ['hip2', 'tycho2', 'cns5', 'gliese', 'simbad', 'held'] as const;
export type MotionlessOutcome = (typeof MOTIONLESS_OUTCOMES)[number];

export function motionlessOutcome({ rescue }: ResolvedProperMotion): MotionlessOutcome {
  // Only a star Hipparcos-2 places brings its own motion past a motionless Gaia row.
  if (rescue === null) return 'hip2';
  return rescue.via === 'none' ? 'held' : rescue.via;
}

/** The lookups, with the magnitude gate applied to the HIP → DR3 cross-walk
 *  (against Hipparcos's printed V) before its inverse is taken, so no rejected
 *  source is ever attributed to the HIP. */
export function buildIndices(inputs: IndexInputs): IdentifierIndices {
  const gaia = {
    gMagOf: (sourceId: string) => inputs.srcToAstrometry.get(sourceId)?.gMag ?? null,
    hasPulledRow: (sourceId: string) => inputs.srcToAstrometry.has(sourceId),
  };
  const xwalkMagRejected: RejectedBinding[] = [];
  const hipToGaia = new Map<number, string>();
  for (const [hip, sourceId] of inputs.hipToGaia) {
    if (magnitudeOutcome(sourceId, printedByHip(inputs.hipVMag, hip)?.value ?? null, gaia) === 'rejected') {
      xwalkMagRejected.push({ hip, sourceId });
      continue;
    }
    hipToGaia.set(hip, sourceId);
  }
  const srcToHip = new Map<string, number>();
  for (const [hip, sourceId] of hipToGaia) if (!srcToHip.has(sourceId)) srcToHip.set(sourceId, hip);
  const hipparcosReference = new Map<number, HipparcosReference>();
  for (const [hip, { letter, offset }] of inputs.hipReferenceComponent) {
    const source = hipToGaia.get(hip);
    const arcsec = inputs.hipMatchArcsec.get(hip);
    hipparcosReference.set(hip, { letter, offset, match: source !== undefined && arcsec !== undefined ? { source, arcsec } : null });
  }

  return {
    hipToGaia,
    hipparcosReference,
    tycToGaia: inputs.tycToGaia,
    matchedTycs: inputs.matchedTycs,
    srcToHip,
    srcToNss: inputs.srcToNss,
    srcToAstrometry: inputs.srcToAstrometry,
    excludedSources: inputs.excludedSources,
    hipToHip2: inputs.hip2,
    hipToManifestGaia: inputs.hipToManifestGaia,
    manifestHds: inputs.manifestHds,
    manifestDesignations: inputs.manifestDesignations,
    dustDimmed: inputs.dustDimmed,
    values: inputs.values,
    motionlessSources: starMotions(inputs, srcToHip),
    hipToCcdm: inputs.ccdm.hipToCcdm,
    ccdmToHips: inputs.ccdm.ccdmToHips,
    simbadWdsSpectra: inputs.simbadWdsSpectra,
    componentSptypeOverrides: inputs.componentSptypeOverrides,
    xwalkMagRejected,
    msc: inputs.msc,
  };
}
