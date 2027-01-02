// The GCVS main table, declared.

import { defineSource } from '../../../util/sources/source';
import { parseGcvsMain } from './gcvs-parse';

export const GCVS = defineSource({
  file: 'data/gcvs/gcvs5.txt',
  hint: 'It is frozen: restore it from the repo (data/gcvs/README.md).',
  rowKey: { id: 'gcvs', cardinality: 'one', text: (name: string) => name },
  parse: (input) => parseGcvsMain(input.text()),
});
