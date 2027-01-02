// OBSERVED_ERRATA, the hand-kept errors no corrections file holds, declared.

import { defineSource } from '../../util/sources/source';
import { observedErrata } from './feeds-pure';

export const OBSERVED_ERRATA = defineSource({
  file: 'data/errata/observed.tsv',
  hint: 'It is hand-curated; see /data/errata/README.md.',
  parse: (input) => observedErrata(input.text(), input),
});
