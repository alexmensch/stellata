// build:local-group's snapshot and aliases, declared.

import { defineSource } from '../util/sources/source';
import { columnTable } from '../util/tsv/table-pure';
import { parseAliases } from './local-group-parse';

export const LVDB = defineSource({ file: 'data/local-group/lvdb-snapshot.csv',
  hint: 'Refresh it by hand from LVDB (/scripts/local-group/README.md#inputs-and-output).', parse: (input) => columnTable({ file: input.file, hint: input.hint, delimiter: 'comma' }, input.text()) });

export const LG_ALIASES = defineSource({
  file: 'data/local-group/aliases.tsv',
  hint: 'It is hand-curated; see data/local-group/README.md.',
  parse: (input) => parseAliases(input.text(), input),
});
