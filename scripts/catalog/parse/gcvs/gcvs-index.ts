// One star's GCVS entry, by any identifier the star carries. See README.md.

import { sourceRowRef } from '../../../util/sources/row-ref-pure';
import type { DustDimmed } from '../../photometry/v-magnitude-pure';
import type { WalkedStar } from '../stars-parse';
import { bridgeGcvsByGaia, type GcvsCounts, type GcvsEntry, type GcvsMain, type VarStarXref } from './gcvs-parse';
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
  readonly sizes: GcvsTableSizes;
}

export function gcvsIndex(main: GcvsMain, xref: VarStarXref): GcvsIndex {
  const named = (by: GcvsMatch['by'], name: string | undefined): GcvsMatch | null =>
    (name === undefined ? null : { name, by, entry: main.get(name) ?? null });
  let gcvsEntries = 0;
  for (const { variability } of main.values()) if (variability !== null) gcvsEntries++;
  return {
    match: ({ gaiaSourceId, hip, hd }) =>
      (gaiaSourceId === null ? null : named('gaia', xref.byGaia.get(gaiaSourceId)))
      ?? (hip === null ? null : named('hip', xref.byHip.get(hip)))
      ?? (hd === null ? null : named('hd', xref.byHd.get(hd))),
    sizes: { gcvsEntries, gcvsHipXrefs: xref.byHip.size, gcvsHdXrefs: xref.byHd.size, gcvsGaiaXrefs: xref.byGaia.size },
  };
}

export const NO_GCVS: GcvsIndex = gcvsIndex(new Map(), { byHip: new Map(), byHd: new Map(), byGaia: new Map() });

/** What a matched star's entry says of the light its own dust hides; null for every other star. */
export function dustDimmedOf(match: GcvsMatch | null): DustDimmed | null {
  if (match === null || match.entry === null || !match.entry.dustDimmed) return null;
  const { maxV } = match.entry;
  return { maxV: maxV === null ? null : { value: maxV, ref: sourceRowRef(GCVS, match.name) } };
}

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
    const dimmed = dustDimmedOf(gcvs.match(record));
    if (dimmed === null) continue;
    if (record.gaiaSourceId !== null) bySource.set(record.gaiaSourceId, dimmed);
    else if (record.hip !== null) bySourcelessHip.set(record.hip, dimmed);
  }
  return { bySource, bySourcelessHip };
}

/** Both files as one lookup, its HIPs bridged to Gaia sources by the DR3 ↔ HIP cross-walk. */
export function readGcvsIndex(hipToGaia: ReadonlyMap<number, string>): GcvsIndex {
  const xref = GCVS_CROSSID.read();
  bridgeGcvsByGaia(xref, hipToGaia);
  return gcvsIndex(GCVS.read(), xref);
}
