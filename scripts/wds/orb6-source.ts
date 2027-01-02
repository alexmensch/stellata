// The Sixth Orbit Catalog, declared.

import { defineSource } from '../util/sources/source';
import { parseOrb6, WDS_HINT, wdsPairRowKey, type Orb6Parse } from './wds-pure';

export const ORB6 = defineSource({
  file: 'data/wds/orb6_orbits.txt',
  hint: WDS_HINT,
  rowKey: wdsPairRowKey('orb6'),
  parse: (input): Orb6Parse => parseOrb6(input.text(), ORB6),
});
