// The parity gate's spine ↔ manifest matcher. See README.md#the-parity-gate.

import { compareDesignations, sameAsClasses, type SameasEdge } from '../../sid/sid-pure';
import { nullableCell } from '../../util/tsv/artifact-pure';
import type { SpineRow } from '../spine/inherited-spine-pure';
import type { MergeDivergenceRow } from './ledger-rows-pure';
import { isSolRecord, manifestDesignations, type ManifestRecord } from './membership-manifest-tsv';
import type { SeedOriginOf } from './seeding/seed-origin-pure';
import { spineRoster } from './seeding/spine-roster-pure';

export interface SpineMatch {
  /** Per spine row: the index of the one manifest row its designation class
   *  reaches, or null. */
  manifestIndex: (number | null)[];
  /** Spine rows none of whose designations the manifest knows. */
  unmatched: number[];
  /** Spine rows whose canonical key's class holds more than one manifest row —
   *  a stored bridge joining two records. */
  multiple: number[];
  /** Manifest rows no spine row reaches — the additions. */
  unreached: number[];
}

/** Resolve every spine row through `sameAsClasses` over the manifest's
 *  designations, the classes SID allocation builds, keying the row on its
 *  first ladder-ranked designation the graph knows — its canonical key. A
 *  lower-ranked designation the label merge moved to a sibling therefore does
 *  not split the match: the SID never rode on it. */
export function matchSpineToManifest(
  spineDesignations: readonly (readonly string[])[],
  manifestRows: readonly ManifestRecord[],
  storedEdges: readonly SameasEdge[],
): SpineMatch {
  const { classes, objectsByClass } = sameAsClasses(
    manifestRows.map(manifestDesignations),
    storedEdges,
  );
  const manifestIndex: (number | null)[] = [];
  const unmatched: number[] = [];
  const multiple: number[] = [];
  const reached = new Set<number>();
  spineDesignations.forEach((set, s) => {
    const key = [...set].sort(compareDesignations).find((d) => classes.has(d));
    const hits = key === undefined ? [] : objectsByClass.get(classes.find(key)) ?? [];
    if (hits.length === 1) {
      const [i] = hits;
      manifestIndex.push(i);
      reached.add(i);
    } else {
      manifestIndex.push(null);
      (hits.length === 0 ? unmatched : multiple).push(s);
    }
  });
  const unreached = manifestRows.map((_, i) => i).filter((i) => !reached.has(i));
  return { manifestIndex, unmatched, multiple, unreached };
}

/** The spine row a record re-founds, by its index: its entry's, else its HIP's, else the one whose lone GJ founds it; null for a record keyed otherwise, an addition. */
export function spineRowOf(
  spine: readonly SpineRow[], originOf: SeedOriginOf,
): (record: Pick<ManifestRecord, 'tyc' | 'hip' | 'term' | 'originKey'>) => number | null {
  const roster = spineRoster(spine);
  const loneGls = new Map(spine.flatMap(({ tyc, hip, gl }, line) => (
    tyc === '' && hip === '' && gl !== '' ? [[originOf({ tyc, hip, gl, sun: false }), line] as const] : [])));
  return ({ tyc, hip, term, originKey }) => {
    if (isSolRecord({ term })) return roster.sun;
    const placed = tyc !== null || hip !== null;
    if (!placed || originKey !== originOf({ tyc: nullableCell(tyc), hip: nullableCell(hip), gl: '', sun: false })) {
      return loneGls.get(originKey) ?? null;
    }
    const own = tyc === null ? null : roster.lineOfTyc(tyc);
    return own ?? (hip === null ? null : roster.lineOfHip(hip));
  };
}

/** Each spine row with the cells its record ships in place of the spine's: what gate (i) matches on. */
export function withSpineDiffs(
  spine: readonly SpineRow[], diffs: readonly MergeDivergenceRow[], lineOf: (diff: MergeDivergenceRow) => number,
): SpineRow[] {
  const out = [...spine];
  for (const diff of diffs) {
    const line = lineOf(diff);
    const row = out[line];
    if (row === undefined || row[diff.cell] !== diff.spine) {
      throw new Error(`merge-divergence.tsv: spine line ${line} prints ${diff.cell} "${row?.[diff.cell]}", not "${diff.spine}"`);
    }
    out[line] = { ...row, [diff.cell]: diff.ships };
  }
  return out;
}
