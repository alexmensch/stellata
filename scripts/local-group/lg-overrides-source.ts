// The Local Group's hand-curated structural overrides, declared.

import { defineSource } from '../util/sources/source';
import { parseOverrides } from './local-group-parse';

export const LG_OVERRIDES = defineSource({
  file: 'data/local-group/overrides.tsv',
  hint: 'It is hand-curated; see /data/local-group/README.md#override-schema.',
  parse: (input) => parseOverrides(input.text(), input),
});
