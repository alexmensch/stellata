// The queued differs cells' dispositions, declared.

import { defineSource } from '../../../util/sources/source';
import { DiffersDispositions, parseDiffersDispositionsTsv } from './differs-dispositions-pure';

export const DIFFERS_DISPOSITIONS = defineSource({
  file: 'data/membership/differs-dispositions.tsv',
  hint: 'It is committed and hand-curated: dispose queued differs rows of merge-divergence.tsv there (README.md#disposing-a-queued-differs-cell).',
  parse: (input) => new DiffersDispositions(parseDiffersDispositionsTsv(input.text(), input)),
});
