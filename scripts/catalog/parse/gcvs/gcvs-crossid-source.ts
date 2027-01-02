// GCVS's cross-identification list, declared.

import { defineSource } from '../../../util/sources/source';
import { parseGcvsCrossref } from './gcvs-parse';

export const GCVS_CROSSID = defineSource({
  file: 'data/gcvs/crossid.txt',
  hint: 'It is frozen: restore it from the repo (data/gcvs/README.md).',
  parse: (input) => parseGcvsCrossref(input.text()),
});
