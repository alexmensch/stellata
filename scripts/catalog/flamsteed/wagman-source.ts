// Wagman 1987's two hand-transcribed tables, the stars with their corrections applied, declared.

import { defineSource, type Declared } from '../../util/sources/source';
import { correctWagmanStars, parseWagmanCorrections, parseWagmanCounts, parseWagmanStars } from './wagman-pure';

const HINT = 'It is transcribed by hand; see /data/flamsteed/README.md.';
const CORRECTIONS: Declared = { file: 'data/flamsteed/wagman1987_corrections.tsv', hint: HINT };

export const WAGMAN_STARS = defineSource({
  file: 'data/flamsteed/wagman1987_stars.tsv',
  hint: HINT,
  members: [CORRECTIONS],
  parse: (input) => {
    const [corrections] = input.members;
    return correctWagmanStars(
      parseWagmanStars(input.text(), input),
      parseWagmanCorrections(corrections.text(), corrections),
      corrections.file,
      input.file,
    );
  },
});

export const WAGMAN_COUNTS = defineSource({
  file: 'data/flamsteed/wagman1987_counts.tsv',
  hint: HINT,
  parse: (input) => parseWagmanCounts(input.text(), input),
});
