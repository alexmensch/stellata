// ASTROMETRY_EXCLUSIONS: the Gaia sources whose fit is curated out. Apart from the other curated tables because build:catalog reads it too. See README.md.

import { defineSource } from '../../util/sources/source';
import { CURATED_HINT, parseAstrometryExclusions } from './curated-pure';

export const ASTROMETRY_EXCLUSIONS = defineSource({
  file: 'data/binaries/astrometry_exclusions.tsv',
  hint: CURATED_HINT,
  parse: (input) => parseAstrometryExclusions(input.text(), input),
});
