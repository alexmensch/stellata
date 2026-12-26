// A component's HD, off the membership record bound to its own identifiers, and the one-HD-on-two-stars check. See README.md#the-hd.

import type { IdentifierIndices } from '../load/indices-pure';
import { wdsRootOf } from '../component-tokens-pure';
import type { MultiplesRecord } from '../multiples-record-pure';
import { ownValue, type ResolvedComponent } from '../resolve/components-pure';

/** The record bound to its own Gaia source, else the source-less record holding its own HIP; none through a copied source. */
export function componentHd(
  c: Pick<ResolvedComponent, 'gaia' | 'hip'>, indices: Pick<IdentifierIndices, 'manifestHds'>,
): number | null {
  const { bySource, bySourcelessHip } = indices.manifestHds;
  if (c.gaia !== null) {
    if (c.gaia.origin.kind !== 'own') return null;
    const { value: source } = c.gaia;
    if (bySource.has(source)) return bySource.get(source) ?? null;
  }
  const hip = ownValue(c.hip);
  return hip === null ? null : bySourcelessHip.get(hip) ?? null;
}

export type HdRow = Pick<MultiplesRecord, 'systemId' | 'comp' | 'hd' | 'gaiaSourceId' | 'gaiaOrigin'>;

export interface HdOnTwoStars {
  readonly wdsId: string;
  readonly hd: number;
  readonly sources: readonly string[];
}

/** README.md#the-hd */
export function manifestSharedHds(records: Iterable<{ readonly hd: number | null }>): ReadonlySet<number> {
  const seen = new Set<number>();
  const shared = new Set<number>();
  for (const { hd } of records) {
    if (hd === null) continue;
    if (seen.has(hd)) shared.add(hd);
    seen.add(hd);
  }
  return shared;
}

/** Rows on a manifest source carrying an HD that is not its record's; one on a source of its own must carry the record's, one on a copied source may carry none. */
export function hdsOffTheirSource(rows: Iterable<HdRow>, hdBySource: ReadonlyMap<string, number | null>): readonly HdRow[] {
  return [...rows].filter((r) => {
    if (r.gaiaSourceId === null || !hdBySource.has(r.gaiaSourceId)) return false;
    if (r.hd === null && r.gaiaOrigin?.kind !== 'own') return false;
    return r.hd !== hdBySource.get(r.gaiaSourceId);
  });
}

/** Each system's HD shipped on components bound to more than one Gaia source, less the manifest's shared HDs. */
export function hdsOnTwoStars(rows: Iterable<HdRow>, sharedHds: ReadonlySet<number>): readonly HdOnTwoStars[] {
  const sourcesBy = new Map<string, { wdsId: string; hd: number; sources: Set<string> }>();
  for (const r of rows) {
    if (r.hd === null || r.gaiaSourceId === null || sharedHds.has(r.hd)) continue;
    const wdsId = wdsRootOf(r.systemId);
    if (wdsId === null) throw new Error(`multiples row ${r.systemId}/${r.comp} names no WDS id`);
    const key = `${wdsId}\t${r.hd}`;
    const entry = sourcesBy.get(key) ?? { wdsId, hd: r.hd, sources: new Set<string>() };
    entry.sources.add(r.gaiaSourceId);
    sourcesBy.set(key, entry);
  }
  return [...sourcesBy.values()]
    .filter((e) => e.sources.size > 1)
    .map((e) => ({ wdsId: e.wdsId, hd: e.hd, sources: [...e.sources].sort() }));
}
