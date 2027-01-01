// Each inherited spine row's cells against the record that carries its line, once the records are decided. See README.md.

import { confirmsLabel } from '../../classic-ids/label-merge/label-merge-pure';
import type { SpineRow } from '../../spine/inherited-spine-pure';
import { nullableCell } from '../../../util/tsv/artifact-pure';
import { SPINE_DIFF_CELLS, type SpineDiff, type SpineDiffCell } from '../ledger-rows-pure';
import type { ManifestRecord } from '../membership-manifest-tsv';

function values(r: ManifestRecord, cell: SpineDiffCell): string[] {
  if (cell === 'flam') return r.flam === null ? [] : [String(r.flam.number)];
  const cells = cell === 'hd' ? [r.hd, ...r.hdAlt] : cell === 'hr' ? [r.hr, ...r.hrAlt] : [r[cell]];
  return cells.flatMap((v) => (v === null ? [] : [String(v)]));
}

export function spineDiffs(row: SpineRow, record: ManifestRecord): SpineDiff[] {
  const differs = (cell: SpineDiff['cell'], spine: string, ships: string): SpineDiff => (
    { cell, change: spine === '' ? 'added' : ships === '' ? 'removed' : 'replaced', spine, ships });
  const tyc = nullableCell(record.tyc);
  return [
    ...(tyc === row.tyc ? [] : [differs('tyc', row.tyc, tyc)]),
    ...SPINE_DIFF_CELLS.flatMap((cell) => {
      const ships = values(record, cell);
      const same = row[cell] === '' ? ships.length === 0 : ships.some((v) => (cell === 'flam' ? v === row[cell] : confirmsLabel(cell, v, row[cell])));
      return same ? [] : [differs(cell, row[cell], ships[0] ?? '')];
    }),
  ];
}
