// Tokovinin's Multiple Star Catalogue tables, declared.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource, type Declared } from '../../util/sources/source';
import {
  applyMscVelocityCorrections, parseMscComponents, parseMscOrbits, parseMscSystems, parseMscVelocityCorrections, type MscOrbitKey, type MscOrbitRow,
} from './msc-pure';

const HINT = 'Re-run `pnpm run refresh:msc`.';

export const MSC_SYSTEMS = defineSource({
  file: DATA_FILES.mscSystems,
  hint: HINT,
  parse: (input) => parseMscSystems(input.text(), input),
});

export const MSC_ORBITS_CORRECTIONS: Declared = {
  file: 'data/msc/msc_orbits_corrections.tsv',
  hint: 'Restore it from the repo — it is hand-curated, not generated.',
};

export const MSC_ORBITS = defineSource({
  file: DATA_FILES.mscOrbits,
  hint: HINT,
  rowKey: { id: 'msc-orbits', cardinality: 'group', text: ({ wdsId, syst }: MscOrbitKey) => `${wdsId}/${syst}` },
  members: [MSC_ORBITS_CORRECTIONS],
  parse: (input): MscOrbitRow[] => {
    const [corrections] = input.members;
    return applyMscVelocityCorrections(parseMscOrbits(input.text(), MSC_ORBITS), parseMscVelocityCorrections(corrections.text(), corrections), corrections);
  },
});

export const MSC_COMPONENTS = defineSource({
  file: DATA_FILES.mscComponents,
  hint: HINT,
  parse: (input) => parseMscComponents(input.text(), input),
});
