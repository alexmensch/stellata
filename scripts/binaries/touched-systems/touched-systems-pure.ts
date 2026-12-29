// Which WDS systems a multiples.tsv change touches. See README.md.

import { readTable } from '../../util/tsv/table-pure';
import { wdsRootOf } from '../component-tokens-pure';
import { MULTIPLES_ROW_KEY } from '../multiples-row-key-pure';
import { MULTIPLES_TSV, type MULTIPLES_COLUMNS } from '../multiples-tsv';

const READ = ['system_id', 'comp', 'orbit_role', 'dist_pc'] as const satisfies readonly (typeof MULTIPLES_COLUMNS)[number][];

const DISTANCE_MOVED = 1.1;

interface Row {
  readonly wdsId: string;
  readonly inPair: boolean;
  readonly distPc: number | null;
}

function rowsOf(table: Uint8Array): Map<string, Row> {
  const rows = new Map<string, Row>();
  // Not the codec: another commit's copy may hold columns or values this checkout's codec refuses.
  for (const row of readTable({ file: MULTIPLES_TSV.file, columns: READ, hint: 'Read at another commit.' }, table)) {
    const systemId = row.requiredText('system_id');
    rows.set(MULTIPLES_ROW_KEY.text({ systemId, comp: row.requiredText('comp') }), {
      wdsId: wdsRootOf(systemId) ?? row.fail(`system_id "${systemId}" names no WDS id`),
      inPair: row.requiredText('orbit_role') !== 'standalone',
      distPc: row.float('dist_pc'),
    });
  }
  return rows;
}

function distanceMoved(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a !== b;
  return Math.max(a, b) > DISTANCE_MOVED * Math.min(a, b);
}

export function touchedSystems(before: Uint8Array, after: Uint8Array): string[] {
  const [old, now] = [rowsOf(before), rowsOf(after)];
  const touched = new Set<string>();
  for (const [key, row] of [...old, ...now]) {
    const [was, is] = [old.get(key), now.get(key)];
    if (was !== undefined && is !== undefined
      ? was.inPair !== is.inPair || distanceMoved(was.distPc, is.distPc)
      : row.inPair) touched.add(row.wdsId);
  }
  return [...touched].sort();
}
