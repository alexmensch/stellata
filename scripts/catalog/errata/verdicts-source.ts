// ERRATA_VERDICTS, what was decided about each erratum, declared.

import { defineSource } from '../../util/sources/source';
import { parseVerdicts } from './verdicts-pure';

export const ERRATA_VERDICTS = defineSource({
  file: 'data/errata/reports.tsv',
  hint: 'It is hand-curated; see /data/errata/README.md.',
  parse: (input) => parseVerdicts(input.text(), input),
});
