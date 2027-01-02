// Tokovinin's Multiple Star Catalogue tables but its pairs (msc-systems-source.ts), declared.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource } from '../../util/sources/source';
import { MSC_ORBITS_CORRECTIONS } from './msc-corrections-source';
import {
  applyMscVelocityCorrections, parseMscComponents, parseMscOrbits, type MscOrbitKey, type MscOrbitRow,
} from './msc-pure';
import { MSC_HINT } from './msc-systems-source';

export const MSC_ORBITS = defineSource({
  file: DATA_FILES.mscOrbits,
  hint: MSC_HINT,
  rowKey: { id: 'msc-orbits', cardinality: 'group', text: ({ wdsId, syst }: MscOrbitKey) => `${wdsId}/${syst}` },
  members: [MSC_ORBITS_CORRECTIONS],
  parse: (input): MscOrbitRow[] => applyMscVelocityCorrections(
    parseMscOrbits(input.text(), MSC_ORBITS), MSC_ORBITS_CORRECTIONS.read(), MSC_ORBITS_CORRECTIONS,
  ),
});

export const MSC_COMPONENTS = defineSource({
  file: DATA_FILES.mscComponents,
  hint: MSC_HINT,
  parse: (input) => parseMscComponents(input.text(), input),
});
