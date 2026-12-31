// Two Tycho-2 entries A and B sharing HIP 10, and the link tables and records the merge-derivation tests weigh them with.

import { SPINE_COLUMNS, type SpineRow } from '../../spine/inherited-spine-pure';
import type { LinkTables } from '../../spine/association-audit-pure';
import type { WitnessVerdict } from '../positional-witness/positional-witness-pure';
import { CellDispositions } from './cell-dispositions-pure';
import {
  derivedOnlyDivergences, mergeDivergences, shippedHolders, unlinkedDivergences, type HolderCells, type MergeDivergence, type MergeLinks,
} from './merge-derivation-pure';
import type { LabelEdit } from './label-edits-pure';
import type { PairDecision } from './pair-rule/pair-rule-pure';

export function row(cells: Partial<SpineRow>): SpineRow {
  const out = {} as SpineRow;
  for (const c of SPINE_COLUMNS) out[c] = cells[c] ?? '';
  return out;
}

export const A = '1-1-1';
export const B = '1-1-2';

export function links(tycSources: Record<string, string>, hipSource: string | null = 'S1'): LinkTables {
  return {
    tycHd: new Map([[B, new Set([100])], ['2-2-2', new Set([300])]]),
    tycHip: new Map([[A, 10], [B, 10], ['2-2-2', 20]]),
    hipHd: new Map([[10, new Set([100])]]),
    hrHd: new Map([[7, 100]]),
    glHip: () => null,
    glHd: () => null,
    sourceOf: {
      tyc: (tyc) => tycSources[tyc] ?? null,
      hip: (hip) => (hip === 10 ? hipSource : null),
      gl: () => null,
    },
    simbad: () => undefined,
  };
}

export const SEPARATIONS = [{ tyc: B, separationArcsec: 0.01 }, { tyc: A, separationArcsec: 2.8 }];
export const ON_B: WitnessVerdict = { kind: 'match', tyc: B, separations: SEPARATIONS };
export const noPosition = (): WitnessVerdict | null => null;

export function mergeLinks(l: LinkTables, spine: readonly SpineRow[] = [], position: WitnessVerdict | null = null): MergeLinks {
  return {
    links: l,
    positionWitness: () => position,
    hipEntries: new Map([[10, [A, B]], [20, ['2-2-2']]]),
    hdHr: new Map([[100, 7], [300, 9]]),
    cns5ByHip: new Map([[20, [{ gl: 'GJ 1234', sourceId: null }]]]),
    v70aByHd: new Map([[300, ['GJ 1234']]]),
    cns5BySource: new Map(),
    cns5ByGj: new Map(),
    holders: shippedHolders(spine.map(shippedAsIs)),
    closePairWitnesses: { iv25Hds: () => undefined, simbadTycHd: new Map(), simbadObjectOf: () => undefined },
    cellDispositions: new CellDispositions(),
    overrides: new Map(),
    positional: { v70a: () => null, tycho2: () => undefined },
  };
}

export const num = (cell: string): number | null => (cell === '' ? null : Number(cell));

/** The row shipped with the labels it carries, as when the label merge moves none. */
export function shippedAsIs(r: SpineRow): HolderCells {
  return {
    tyc: r.tyc === '' ? null : r.tyc, hip: num(r.hip), hd: num(r.hd), hr: num(r.hr),
    gl: r.gl === '' ? null : r.gl, hdAlt: [], hrAlt: [], gaiaSourceId: r.gaia_source_id === '' ? null : r.gaia_source_id,
    originKey: `spine:${r.tyc}`,
  };
}

export function divergences(
  r: SpineRow, m: MergeLinks, decided?: PairDecision, received = false, shipped = shippedAsIs(r), edits: readonly LabelEdit[] = [],
): MergeDivergence[] {
  return mergeDivergences(
    r, shipped, [...unlinkedDivergences(r, shipped, m), ...derivedOnlyDivergences(r, shipped, m)], edits, m, decided, received,
  );
}
