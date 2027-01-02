// One star's GCVS entry, by any identifier the star carries. See README.md.

import { angularSeparationArcsec } from '../../../../src/astro-core/equatorial-basis';
import { emptyDirectionSources, resolveDirection, type DirectionLookups } from '../../distance/direction-cascade';
import { heldWhereMeasured, positionAt, type MeasuredPosition } from '../../measured-position/measured-position-pure';
import { sourceRowRef } from '../../../util/sources/row-ref-pure';
import type { WalkedStar } from '../stars-parse';
import { bridgeGcvsByGaia, type GcvsCounts, type GcvsEntry, type GcvsMain, type VarStarXref } from './gcvs-parse';
import { DUST_DIMMED_PUBLISHED, type DustDimmed, type PublishedValues } from './dust-dimmed-source';
import { GCVS, GCVS_CROSSID } from './gcvs-source';

export type GcvsKeys = Pick<WalkedStar, 'gaiaSourceId' | 'hip' | 'hd' | 'tyc' | 'gl'>;

/** How far from GCVS's position a star may stand and still be its variable, by the identifier that named it: README.md#the-position-check. */
export const GCVS_MATCH_MAX_ARCSEC = { gaia: 30, hip: 30, hd: 13 } as const satisfies Record<GcvsMatch['by'], number>;

export interface GcvsMatch {
  readonly kind: 'matched';
  readonly name: string;
  readonly by: 'gaia' | 'hip' | 'hd';
  /** Null where the main table holds no entry under the name the cross-reference gives. */
  readonly entry: GcvsEntry | null;
}

/** A star whose identifier the cross-reference gives a variable that GCVS puts elsewhere. */
export interface GcvsElsewhere {
  readonly kind: 'elsewhere';
}

export type GcvsTableSizes = Pick<GcvsCounts, 'gcvsEntries' | 'gcvsHipXrefs' | 'gcvsHdXrefs' | 'gcvsGaiaXrefs'>;

export interface GcvsIndex {
  /** The star's own entry, through its Gaia source, else its HIP, else its HD; null where none names it. */
  readonly match: (star: GcvsKeys) => GcvsMatch | GcvsElsewhere | null;
  /** What the star's entry and the literature say of the light its own dust hides; null for every other star. */
  readonly dustDimmed: (star: GcvsKeys) => DustDimmed | null;
  readonly sizes: GcvsTableSizes;
}

/** Null where GCVS or every catalogue states no position, which refutes nothing. */
function apartArcsec(place: MeasuredPosition | null, { gaiaSourceId, hip, tyc, gl }: GcvsKeys, directions: DirectionLookups): number | null {
  if (place === null) return null;
  const star = resolveDirection({ sourceId: gaiaSourceId, hip, tyc, gl, simbad: null, closestCompanionArcsec: null, curated: null }, directions);
  if (star.via === 'none') return null;
  const at = (position: MeasuredPosition) => heldWhereMeasured(positionAt(position, place.epoch.ra)).direction;
  return angularSeparationArcsec(at(place), at(star.value.position));
}

export function gcvsIndex(main: GcvsMain, xref: VarStarXref, published: ReadonlyMap<string, PublishedValues>, directions: DirectionLookups): GcvsIndex {
  for (const name of published.keys()) {
    if (main.get(name)?.dustDimmed !== true) throw new Error(`${DUST_DIMMED_PUBLISHED.file}: ${name} is no dust-dimmed GCVS entry. ${DUST_DIMMED_PUBLISHED.hint}`);
  }
  let gcvsEntries = 0;
  for (const { variability } of main.values()) if (variability !== null) gcvsEntries++;
  const match: GcvsIndex['match'] = (star) => {
    const { gaiaSourceId, hip, hd } = star;
    const names = [
      ['gaia', gaiaSourceId === null ? undefined : xref.byGaia.get(gaiaSourceId)],
      ['hip', hip === null ? undefined : xref.byHip.get(hip)],
      ['hd', hd === null ? undefined : xref.byHd.get(hd)],
    ] as const;
    let elsewhere: GcvsElsewhere | null = null;
    for (const [by, name] of names) {
      if (name === undefined) continue;
      const entry = main.get(name) ?? null;
      const apart = apartArcsec(entry?.place ?? null, star, directions);
      if (apart === null || apart <= GCVS_MATCH_MAX_ARCSEC[by]) return { kind: 'matched', name, by, entry };
      elsewhere = { kind: 'elsewhere' };
    }
    return elsewhere;
  };
  return {
    match,
    dustDimmed: (star) => {
      const found = match(star);
      if (found?.kind !== 'matched' || found.entry === null || !found.entry.dustDimmed) return null;
      const { name, entry: { maxV } } = found;
      return { maxV: maxV === null ? null : { value: maxV, ref: sourceRowRef(GCVS, name) }, published: published.get(name) ?? {} };
    },
    sizes: { gcvsEntries, gcvsHipXrefs: xref.byHip.size, gcvsHdXrefs: xref.byHd.size, gcvsGaiaXrefs: xref.byGaia.size },
  };
}

export const NO_GCVS: GcvsIndex = gcvsIndex(new Map(), { byHip: new Map(), byHd: new Map(), byGaia: new Map() }, new Map(), emptyDirectionSources());

/** The dust-dimmed stars among the manifest's records, by what a component is bound to. */
export interface DustDimmedStars {
  readonly bySource: ReadonlyMap<string, DustDimmed>;
  /** Only the records binding no Gaia source. */
  readonly bySourcelessHip: ReadonlyMap<number, DustDimmed>;
}

export function dustDimmedStars(records: Iterable<GcvsKeys>, gcvs: GcvsIndex): DustDimmedStars {
  const bySource = new Map<string, DustDimmed>();
  const bySourcelessHip = new Map<number, DustDimmed>();
  for (const record of records) {
    const dimmed = gcvs.dustDimmed(record);
    if (dimmed === null) continue;
    if (record.gaiaSourceId !== null) bySource.set(record.gaiaSourceId, dimmed);
    else if (record.hip !== null) bySourcelessHip.set(record.hip, dimmed);
  }
  return { bySource, bySourcelessHip };
}

/** The dust-dimmed star a component's own identifiers name; null for every other. */
export function dustDimmedAt({ bySource, bySourcelessHip }: DustDimmedStars, gaiaSourceId: string | null, hip: number | null): DustDimmed | null {
  return (gaiaSourceId === null ? null : bySource.get(gaiaSourceId)) ?? (hip === null ? null : bySourcelessHip.get(hip)) ?? null;
}

/** GCVS's two files and the published values as one lookup, its HIPs bridged to Gaia sources by the DR3 ↔ HIP cross-walk, each star placed by `directions`. */
export function readGcvsIndex(hipToGaia: ReadonlyMap<number, string>, directions: DirectionLookups): GcvsIndex {
  const xref = GCVS_CROSSID.read();
  bridgeGcvsByGaia(xref, hipToGaia);
  return gcvsIndex(GCVS.read(), xref, DUST_DIMMED_PUBLISHED.read(), directions);
}
