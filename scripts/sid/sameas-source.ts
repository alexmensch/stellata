// The stored same-as edges, declared: the curated overrides.

import { defineSource } from '../util/sources/source';
import { parseSameasOverridesTsv } from './sid-pure';

export const SAMEAS_OVERRIDES = defineSource({
  file: 'data/sid/sameas-overrides.tsv',
  hint: 'Same-as edges are curated (/docs/sid.md#41-same-as-equivalence-graph).',
  parse: (input) => parseSameasOverridesTsv(input.text(), input),
});
