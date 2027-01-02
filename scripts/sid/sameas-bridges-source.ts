// The stored same-as edges, declared: every committed Gaia-release bridge.

import { defineFolder } from '../util/sources/source';
import { parseSameasTsv } from './sid-pure';

export const SAMEAS_BRIDGES = defineFolder({
  dir: 'data/sid/bridges',
  hint: 'Bridges are reviewed and committed per Gaia release (/docs/sid.md#6-gaia-data-release-reconciliation).',
  include: (name) => name.endsWith('.tsv'),
  parse: (folder) => folder.members.flatMap((bridge) => parseSameasTsv(bridge.text(), bridge)),
});
