// Wagman 1987's two hand-transcribed tables, the stars with their corrections applied, declared.

import { defineSource } from '../../util/sources/source';
import { WAGMAN_CORRECTIONS } from './wagman-corrections-source';
import { correctWagmanStars, parseWagmanCounts, parseWagmanStars } from './wagman-pure';

const HINT = 'It is transcribed by hand; see /data/flamsteed/README.md.';

export const WAGMAN_STARS = defineSource({
  file: 'data/flamsteed/wagman1987_stars.tsv',
  hint: HINT,
  members: [WAGMAN_CORRECTIONS],
  parse: (input) => correctWagmanStars(
    parseWagmanStars(input.text(), input),
    WAGMAN_CORRECTIONS.read(),
    WAGMAN_CORRECTIONS.file,
    input.file,
  ),
});

export const WAGMAN_COUNTS = defineSource({
  file: 'data/flamsteed/wagman1987_counts.tsv',
  hint: HINT,
  parse: (input) => parseWagmanCounts(input.text(), input),
});
