// The primaries' links between HD, HR, GJ and HIP, indexed as the seeds read them. See README.md.

import { pushTo } from '../../../util/map-buckets-pure';
import { formatGlieseDisplay } from '../../classic-ids/label-merge/label-merge-pure';
import type { GlieseRow } from '../../gliese-parse-pure';
import type { LinkTables } from '../../primaries/link-tables-pure';
import type { PrimaryTables } from '../../primaries/primaries-index-pure';
import { cns5Gl } from '../../classic-ids/classic-ids-parse';

/** One CNS5 row's GJ, in the record's form, and the Gaia source the row carries. */
export interface Cns5Named { readonly gl: string; readonly sourceId: string | null }

/** What the label cells are derived from. */
export interface LabelLinks {
  hdHr: ReadonlyMap<number, number>;
  /** CNS5's rows by their `hip`. */
  cns5ByHip: ReadonlyMap<number, readonly Cns5Named[]>;
  /** V/70A's rows by their `HD`, in the record's GJ form. */
  v70aByHd: ReadonlyMap<number, readonly string[]>;
  /** CNS5's rows by their own Gaia source, in the record's GJ form. */
  cns5BySource: ReadonlyMap<string, readonly string[]>;
}

export function labelLinksFrom(tables: PrimaryTables, { hrHd }: Pick<LinkTables, 'hrHd'>): LabelLinks {
  const cns5ByHip = new Map<number, Cns5Named[]>();
  const cns5BySource = new Map<string, string[]>();
  for (const r of tables.cns5) {
    const star = { gl: cns5Gl(r), sourceId: r.gaiaSourceId };
    if (r.hip !== null) pushTo(cns5ByHip, r.hip, star);
    if (r.gaiaSourceId !== null) pushTo(cns5BySource, r.gaiaSourceId, star.gl);
  }
  const v70aByHd = new Map<number, string[]>();
  for (const r of tables.gliese.byKey.values()) if (r.hd !== null) pushTo(v70aByHd, r.hd, v70aGl(r));
  return { hdHr: hdToHr(hrHd), cns5ByHip, v70aByHd, cns5BySource };
}

export function hdToHr(hrHd: ReadonlyMap<number, number>): Map<number, number> {
  const out = new Map<number, number>();
  for (const [hr, hd] of hrHd) {
    const other = out.get(hd);
    if (other !== undefined) throw new Error(`V/50 gives HD ${hd} to both HR ${other} and HR ${hr}`);
    out.set(hd, hr);
  }
  return out;
}

/** A V/70A entry in the record's GJ form, whichever of the catalogue's four prefixes it prints (../../gliese-parse-pure.ts). */
function v70aGl(row: GlieseRow): string {
  return formatGlieseDisplay(`${row.name.replace(/^(Gl|GJ|NN|Wo)\s+/i, '')}${row.comp}`.replace(/\s+/g, ''));
}

