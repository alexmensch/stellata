// One star's GCVS entry, by any identifier the star carries. See README.md.

import { angularSeparationArcsec } from '../../../../src/astro-core/equatorial-basis';
import { isPairVariable } from '../../../../src/catalog-format/record/catalog-pure';
import { emptyDirectionSources, resolveDirection, type DirectionLookups } from '../../distance/direction-cascade';
import { heldWhereMeasured, positionAt, type MeasuredPosition } from '../../measured-position/measured-position-pure';
import type { CitedValue } from '../../cascade-result';
import { sourceRowRef } from '../../../util/sources/row-ref-pure';
import type { WalkedStar } from '../stars-parse';
import { bridgeGcvsByGaia, type GcvsCounts, type GcvsEntry, type GcvsMain, type VarStarXref } from './gcvs-parse';
import type { GcvsLight, GcvsLights } from './gcvs-light-pure';
import { DUST_DIMMED_PUBLISHED, type PublishedValues } from './dust-dimmed-source';
import { GCVS_CROSSID } from './gcvs-crossid-source';
import { GCVS } from './gcvs-source';

export type GcvsKeys = Pick<WalkedStar, 'gaiaSourceId' | 'hip' | 'hd' | 'tyc' | 'gl'>;

/** How far from GCVS's position a star may stand and still be its variable, by the identifier that named it: README.md#the-position-check. */
export const GCVS_MATCH_MAX_ARCSEC = { gaia: 30, hip: 30, hd: 12.4 } as const satisfies Record<GcvsMatch['by'], number>;

export interface GcvsMatch {
  readonly kind: 'matched';
  readonly name: string;
  readonly by: 'gaia' | 'hip' | 'hd';
  /** From GCVS's position; null where GCVS or every catalogue states none, which refutes nothing. */
  readonly apartArcsec: number | null;
  /** Null where the main table holds no entry under the name the cross-reference gives. */
  readonly entry: GcvsEntry | null;
}

/** A star whose identifier the cross-reference gives a variable that GCVS puts elsewhere. */
export interface GcvsElsewhere extends Pick<GcvsMatch, 'name' | 'by'> {
  readonly kind: 'elsewhere';
  readonly apartArcsec: number;
}

export type GcvsTableSizes = Pick<GcvsCounts, 'gcvsEntries' | 'gcvsHipXrefs' | 'gcvsHdXrefs' | 'gcvsGaiaXrefs'>;

export interface GcvsIndex {
  /** The star's own entry, through its Gaia source, else its HIP, else its HD; null where none names it. */
  readonly match: (star: GcvsKeys) => GcvsMatch | GcvsElsewhere | null;
  /** What the star's entry and the literature say of its light; null where the V cascade needs neither. */
  readonly light: (star: GcvsKeys) => GcvsLight | null;
  readonly sizes: GcvsTableSizes;
}

function separationFrom(place: MeasuredPosition | null, { gaiaSourceId, hip, tyc, gl }: GcvsKeys, directions: DirectionLookups): number | null {
  if (place === null) return null;
  const star = resolveDirection({ sourceId: gaiaSourceId, hip, tyc, gl, simbad: null, closestCompanionArcsec: null, curated: null }, directions);
  if (star.via === 'none') return null;
  const at = (position: MeasuredPosition) => heldWhereMeasured(positionAt(position, place.epoch.ra)).direction;
  return angularSeparationArcsec(at(place), at(star.value.position));
}

export function gcvsIndex(main: GcvsMain, xref: VarStarXref, published: ReadonlyMap<string, PublishedValues>, directions: DirectionLookups): GcvsIndex {
  for (const name of published.keys()) {
    if (main.get(name)?.steady !== 'dust-dimmed') throw new Error(`${DUST_DIMMED_PUBLISHED.file}: ${name} is no dust-dimmed GCVS entry. ${DUST_DIMMED_PUBLISHED.hint}`);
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
      const apartArcsec = separationFrom(entry?.place ?? null, star, directions);
      if (apartArcsec === null || apartArcsec <= GCVS_MATCH_MAX_ARCSEC[by]) return { kind: 'matched', name, by, entry, apartArcsec };
      elsewhere = { kind: 'elsewhere', name, by, apartArcsec };
    }
    return elsewhere;
  };
  return {
    match,
    light: (star) => {
      const found = match(star);
      if (found?.kind !== 'matched' || found.entry === null) return null;
      const { name, entry: { maxV, steady, variability } } = found;
      const cited = <T>(value: T): CitedValue<T> => ({ value, ref: sourceRowRef(GCVS, name) });
      if (steady === 'erupts') return { kind: 'erupts' };
      if (steady === 'dust-dimmed') return { kind: 'dust-dimmed', maxV: maxV === null ? null : cited(maxV), published: published.get(name) ?? {} };
      if (variability === null || variability.vRange === null || isPairVariable(variability.varType)) return null;
      return { kind: 'pulsating', vRange: cited(variability.vRange) };
    },
    sizes: { gcvsEntries, gcvsHipXrefs: xref.byHip.size, gcvsHdXrefs: xref.byHd.size, gcvsGaiaXrefs: xref.byGaia.size },
  };
}

export const NO_GCVS: GcvsIndex = gcvsIndex(new Map(), { byHip: new Map(), byHd: new Map(), byGaia: new Map() }, new Map(), emptyDirectionSources());

export function gcvsLights(records: Iterable<GcvsKeys>, gcvs: GcvsIndex): GcvsLights {
  const bySource = new Map<string, GcvsLight>();
  const bySourcelessHip = new Map<number, GcvsLight>();
  for (const record of records) {
    const light = gcvs.light(record);
    if (light === null) continue;
    if (record.gaiaSourceId !== null) bySource.set(record.gaiaSourceId, light);
    else if (record.hip !== null) bySourcelessHip.set(record.hip, light);
  }
  return { bySource, bySourcelessHip };
}

/** GCVS's two files and the published values as one lookup, its HIPs bridged to Gaia sources by the DR3 ↔ HIP cross-walk, each star placed by `directions`. */
export function readGcvsIndex(hipToGaia: ReadonlyMap<number, string>, directions: DirectionLookups): GcvsIndex {
  const xref = GCVS_CROSSID.read();
  bridgeGcvsByGaia(xref, hipToGaia);
  return gcvsIndex(GCVS.read(), xref, DUST_DIMMED_PUBLISHED.read(), directions);
}
