// One star's GCVS entry, by any identifier the star carries. See README.md.

import { sourceRowRef } from '../../../util/sources/row-ref-pure';
import type { WalkedStar } from '../stars-parse';
import { bridgeGcvsByGaia, type GcvsCounts, type GcvsEntry, type GcvsMain, type VarStarXref } from './gcvs-parse';
import { DUST_DIMMED_PUBLISHED, type DustDimmed, type PublishedValues } from './dust-dimmed-source';
import { GCVS, GCVS_CROSSID } from './gcvs-source';

export type GcvsKeys = Pick<WalkedStar, 'gaiaSourceId' | 'hip' | 'hd'>;

export interface GcvsMatch {
  readonly name: string;
  readonly by: 'gaia' | 'hip' | 'hd';
  /** Null where the main table holds no entry under the name the cross-reference gives. */
  readonly entry: GcvsEntry | null;
}

export type GcvsTableSizes = Pick<GcvsCounts, 'gcvsEntries' | 'gcvsHipXrefs' | 'gcvsHdXrefs' | 'gcvsGaiaXrefs'>;

export interface GcvsIndex {
  /** The star's own entry, through its Gaia source, else its HIP, else its HD. */
  readonly match: (star: GcvsKeys) => GcvsMatch | null;
  /** What the star's entry and the literature say of the light its own dust hides; null for every other star. */
  readonly dustDimmed: (star: GcvsKeys) => DustDimmed | null;
  readonly sizes: GcvsTableSizes;
}

export function gcvsIndex(main: GcvsMain, xref: VarStarXref, published: ReadonlyMap<string, PublishedValues>): GcvsIndex {
  for (const name of published.keys()) {
    if (main.get(name)?.dustDimmed !== true) throw new Error(`${DUST_DIMMED_PUBLISHED.file}: ${name} is no dust-dimmed GCVS entry. ${DUST_DIMMED_PUBLISHED.hint}`);
  }
  const named = (by: GcvsMatch['by'], name: string | undefined): GcvsMatch | null =>
    (name === undefined ? null : { name, by, entry: main.get(name) ?? null });
  let gcvsEntries = 0;
  for (const { variability } of main.values()) if (variability !== null) gcvsEntries++;
  const match: GcvsIndex['match'] = ({ gaiaSourceId, hip, hd }) =>
    (gaiaSourceId === null ? null : named('gaia', xref.byGaia.get(gaiaSourceId)))
    ?? (hip === null ? null : named('hip', xref.byHip.get(hip)))
    ?? (hd === null ? null : named('hd', xref.byHd.get(hd)));
  return {
    match,
    dustDimmed: (star) => {
      const found = match(star);
      if (found === null || found.entry === null || !found.entry.dustDimmed) return null;
      const { name, entry: { maxV } } = found;
      return { maxV: maxV === null ? null : { value: maxV, ref: sourceRowRef(GCVS, name) }, published: published.get(name) ?? {} };
    },
    sizes: { gcvsEntries, gcvsHipXrefs: xref.byHip.size, gcvsHdXrefs: xref.byHd.size, gcvsGaiaXrefs: xref.byGaia.size },
  };
}

export const NO_GCVS: GcvsIndex = gcvsIndex(new Map(), { byHip: new Map(), byHd: new Map(), byGaia: new Map() }, new Map());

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

/** GCVS's two files and the published values as one lookup, its HIPs bridged to Gaia sources by the DR3 ↔ HIP cross-walk. */
export function readGcvsIndex(hipToGaia: ReadonlyMap<number, string>): GcvsIndex {
  const xref = GCVS_CROSSID.read();
  bridgeGcvsByGaia(xref, hipToGaia);
  return gcvsIndex(GCVS.read(), xref, DUST_DIMMED_PUBLISHED.read());
}
