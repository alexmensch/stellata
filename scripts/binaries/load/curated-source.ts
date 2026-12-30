// The binaries pipeline's hand-curated tables, declared.

import { defineSource } from '../../util/sources/source';
import {
  CURATED_HINT, parseComponentSptypeOverrides, parseOpticalPairRejections, parseOrb6ComponentOverrides,
} from './curated-pure';

export const ORB6_COMPONENT_OVERRIDES = defineSource({
  file: 'data/binaries/orb6_component_overrides.tsv',
  hint: CURATED_HINT,
  parse: (input) => parseOrb6ComponentOverrides(input.text(), input),
});

export const COMPONENT_SPTYPE_OVERRIDES = defineSource({
  file: 'data/binaries/component_sptype_overrides.tsv',
  hint: CURATED_HINT,
  parse: (input) => parseComponentSptypeOverrides(input.text(), input),
});

export const OPTICAL_PAIR_REJECTIONS = defineSource({
  file: 'data/binaries/optical_pair_rejections.tsv',
  hint: CURATED_HINT,
  parse: (input) => parseOpticalPairRejections(input.text(), input),
});
