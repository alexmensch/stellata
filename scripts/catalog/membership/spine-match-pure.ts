// The parity gate's spine ↔ manifest matcher. See README.md#the-parity-gate.

import { compareDesignations, sameAsClasses, type SameasEdge } from '../../sid/sid-pure';
import { rowIndexByTyc, type SpineRow } from '../spine/inherited-spine-pure';
import type { MergeDivergenceKind, MergeDivergenceRow } from './ledger-rows-pure';
import { manifestDesignations, type ManifestRecord } from './membership-manifest-tsv';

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

export const RECORD_MOVE_KINDS = ['pair_moves', 'hip_leaves'] as const satisfies readonly MergeDivergenceKind[];
export type RecordMove = Pick<MergeDivergenceRow, 'tyc' | 'hd' | 'gl' | 'derived'> & {
  divergence: (typeof RECORD_MOVE_KINDS)[number];
};

export function isRecordMove<R extends MergeDivergenceRow>(row: R): row is R & RecordMove {
  return (RECORD_MOVE_KINDS as readonly MergeDivergenceKind[]).includes(row.divergence);
}

export function withRecordMoves(rows: readonly SpineRow[], moves: readonly RecordMove[]): SpineRow[] {
  const byTyc = rowIndexByTyc(rows);
  const out = [...rows];
  for (const move of moves) {
    const from = move.tyc === null ? undefined : byTyc.get(move.tyc);
    const to = byTyc.get(move.derived);
    if (from === undefined || out[from].hip === '') {
      throw new Error(`${move.divergence} ${move.tyc} -> ${move.derived} names no HIP-carrying spine row`);
    }
    if (move.divergence === 'pair_moves') {
      if (to === undefined || out[to].hip !== '') {
        throw new Error(`pair_moves ${move.tyc} -> ${move.derived} names no receiving spine row, or one with a HIP of its own`);
      }
      out[to] = { ...out[to], hip: out[from].hip };
      out[from] = { ...out[from], hip: '' };
    } else {
      if (to !== undefined) {
        throw new Error(`hip_leaves ${move.tyc} -> ${move.derived} lands on a spine row`);
      }
      out[from] = { ...out[from], hip: '', hd: move.hd === null ? '' : String(move.hd), gl: move.gl ?? '' };
    }
  }
  return out;
}
