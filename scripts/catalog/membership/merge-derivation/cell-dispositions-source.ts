// The queued cells' dispositions, declared.

import { defineSource } from '../../../util/sources/source';
import { parseCellDispositionsTsv } from './cell-dispositions-pure';

export const CELL_DISPOSITIONS = defineSource({
  file: 'data/membership/cell-dispositions.tsv',
  hint: 'It is committed and hand-curated: README.md#disposing-a-queued-cell.',
  parse: (input) => parseCellDispositionsTsv(input.text(), input),
});
