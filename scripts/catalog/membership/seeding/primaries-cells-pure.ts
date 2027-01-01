// Every identifier a primaries record can bind from. See README.md#every-cell-a-binding-starts-from.

import type { PrimaryIndex, PrimaryTables } from '../../spine/primaries-audit-pure';
import { cns5Gl } from '../additions/addition-items-pure';
import type { BindingCells } from '../binding/binding-derivation-pure';
import type { PairLinks } from '../merge-derivation/pair-rule/pair-rule-pure';
import type { PairDisposition } from '../pair-review-dispositions-pure';
import type { CellDisposition } from '../merge-derivation/cell-dispositions-pure';
import { placeHips } from './hip-placement-pure';
import { printedGl, seedPlaces, seedRulings, v70aRowsByNumber } from './seed-records-pure';

export function primariesCells(
  tables: PrimaryTables, idx: Pick<PrimaryIndex, 'tycToHds'>, links: PairLinks,
  pairDispositions: ReadonlyMap<number, PairDisposition>, cellDispositions: Iterable<CellDisposition>,
): BindingCells[] {
  const placed = placeHips(tables.hipI239, links, pairDispositions, seedRulings(cellDispositions).blends, () => true);
  const gls = new Set([...tables.cns5.map((r) => cns5Gl(r)!), ...[...v70aRowsByNumber(tables.gliese).values()].flat().map(printedGl)]);
  return [
    ...seedPlaces(idx.tycToHds.keys(), placed).map(({ tyc, hip }) => ({ tyc: tyc ?? '', hip: hip === null ? '' : String(hip), gl: '' })),
    ...[...gls].map((gl) => ({ tyc: '', hip: '', gl })),
  ];
}
