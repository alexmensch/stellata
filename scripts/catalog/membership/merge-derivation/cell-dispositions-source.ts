// The queued cells' dispositions, declared.

import { defineSource } from '../../../util/sources/source';
import { CellDispositions, parseCellDispositionsTsv } from './cell-dispositions-pure';

export const CELL_DISPOSITIONS = defineSource({
  file: 'data/membership/cell-dispositions.tsv',
  hint: 'It is committed and hand-curated: dispose queued differs and derived_only rows of merge-divergence.tsv there (README.md#disposing-a-queued-cell).',
  parse: (input) => new CellDispositions(parseCellDispositionsTsv(input.text(), input)),
});
