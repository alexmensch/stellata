// The curated corrections to the MSC's orbit velocities, declared.

import { defineSource } from '../../util/sources/source';
import { parseMscVelocityCorrections } from './msc-pure';

export const MSC_ORBITS_CORRECTIONS = defineSource({
  file: 'data/msc/msc_orbits_corrections.tsv',
  hint: 'Restore it from the repo — it is hand-curated, not generated.',
  parse: (input) => parseMscVelocityCorrections(input.text(), input),
});
