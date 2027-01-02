// The primaries' own cross-references as lookup tables: which designations each links to one star. See README.md.

import { iv25HdSets } from '../simbad/close-pair-hd-pure';
import type { PrimaryTables } from './primaries-audit-pure';

/** The primaries' own cross-references, keyed by the cell each one indexes. */
export interface LinkTables {
  /** IV/25 — TYC → the HD numbers it carries. */
  tycHd: ReadonlyMap<string, ReadonlySet<number>>;
  /** I/239's `HD` column and IV/27A's `hip` column — HIP → HD numbers. */
  hipHd: ReadonlyMap<number, ReadonlySet<number>>;
  /** V/50 — HR → HD. */
  hrHd: ReadonlyMap<number, number>;
  /** The Gaia source each cell's best-neighbour walk names. */
  sourceOf: {
    tyc: (tyc: string) => string | null;
    hip: (hip: number) => string | null;
  };
}

export function linkTablesFrom(tables: PrimaryTables): LinkTables {
  const hipHd = new Map<number, Set<number>>();
  const addHipHd = (hip: number, hd: number): void => {
    const set = hipHd.get(hip) ?? new Set<number>();
    set.add(hd);
    hipHd.set(hip, set);
  };
  for (const [hip, hd] of tables.i239HipHd) addHipHd(hip, hd);
  for (const r of tables.iv27a) if (r.hip !== null) addHipHd(r.hip, r.hd);
  const hrHd = new Map<number, number>();
  for (const r of tables.v50) if (r.hd !== null) hrHd.set(r.hr, r.hd);
  return {
    tycHd: iv25HdSets(tables.iv25),
    hipHd,
    hrHd,
    sourceOf: {
      tyc: (tyc) => tables.tycToSource.get(tyc) ?? null,
      hip: (hip) => tables.hipToSource.get(hip) ?? null,
    },
  };
}
