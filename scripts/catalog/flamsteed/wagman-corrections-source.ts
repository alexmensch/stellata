// The corrections to Wagman 1987's transcribed stars, declared.

import { defineSource } from '../../util/sources/source';
import { parseWagmanCorrections } from './wagman-pure';

export const WAGMAN_CORRECTIONS = defineSource({
  file: 'data/flamsteed/wagman1987_corrections.tsv',
  hint: 'It is curated by hand; see /data/flamsteed/README.md.',
  parse: (input) => parseWagmanCorrections(input.text(), input),
});
