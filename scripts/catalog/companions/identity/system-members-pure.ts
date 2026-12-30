// Which multiples.tsv rows name components of one system. See README.md#system-members.

import { reached } from '../../../binaries/placement/system-groups-pure';
import { rowSyntheticId, wdsRootOf } from '../../../binaries/component-tokens-pure';
import { addTo } from '../../../util/map-buckets-pure';
import type { MultiplesTsvRow } from '../multiples-row';

export interface SystemRow {
  readonly row: MultiplesTsvRow;
  /** The component's synthetic key, which its record carries where it has no identifier of its own. */
  readonly synthKey: string;
  readonly system: number;
}

/** Over the whole file's rows. */
export function systemRows(rows: readonly MultiplesTsvRow[]): SystemRow[] {
  const primaryOf = new Map(rows.flatMap((r) => (r.orbitRole === 'primary' ? [[r.systemId, r.comp] as const] : [])));
  const keyed = rows.map((row) => ({ row, synthKey: rowSyntheticId(row, primaryOf.get(row.systemId) ?? null) }));
  const links = new Map<string, Set<string>>();
  const link = (component: string, sharing: string): void => {
    addTo(links, component, sharing);
    addTo(links, sharing, component);
  };
  for (const { row, synthKey } of keyed) {
    link(synthKey, `pair ${row.systemId}`);
    if (row.distPc !== null) link(synthKey, `placed ${wdsRootOf(row.systemId)} ${row.distPc}`);
  }
  const all = new Set(links.keys());
  const systemOf = new Map<string, number>();
  for (const from of all) {
    if (systemOf.has(from)) continue;
    const system = systemOf.size;
    for (const key of reached([from], links, all)) systemOf.set(key, system);
  }
  return keyed.map((k) => ({ ...k, system: systemOf.get(k.synthKey)! }));
}

/** The system a `system_id` belongs to: a pair's two rows are always in one. */
export type SystemOf = (systemId: string) => number;

export function systemLookup(rows: readonly SystemRow[]): SystemOf {
  const systems = new Map(rows.map(({ row, system }) => [row.systemId, system]));
  return (systemId) => {
    const system = systems.get(systemId);
    if (system === undefined) throw new Error(`multiples.tsv holds no row of ${systemId}`);
    return system;
  };
}
