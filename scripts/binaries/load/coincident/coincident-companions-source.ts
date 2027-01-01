// The curated verdicts on two companions at one place, declared.

import { defineSource } from '../../../util/sources/source';
import { CURATED_HINT } from '../curated-pure';
import { parseCoincidentCompanions } from './coincident-companions-pure';

export const COINCIDENT_COMPANIONS = defineSource({
  file: 'data/binaries/coincident_companions.tsv',
  hint: CURATED_HINT,
  parse: (input) => parseCoincidentCompanions(input.text(), input),
});
