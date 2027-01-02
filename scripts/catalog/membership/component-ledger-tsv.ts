// Codec for data/membership/component-ledger.tsv. See seeding/README.md#the-component-ledger.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { isValidDesignation } from '../../sid/sid-pure';
import { defineArtifact } from '../../util/tsv/artifact-pure';
import { recordKeyCells, rowRecordIdentifiers } from '../lineage/identity/identity-pure';
import { COMPONENT_LEDGER_COLUMNS, COMPONENT_REASONS, type ComponentLedgerRow } from './ledger-rows-pure';

export const COMPONENT_LEDGER = defineArtifact({
  file: DATA_FILES.componentLedger,
  columns: COMPONENT_LEDGER_COLUMNS,
  hint: 'Re-run `pnpm run build:membership`.',
  order: 'by-line',
  decode: (row): ComponentLedgerRow => {
    const componentOf = row.raw('component_of');
    if (!isValidDesignation(componentOf)) return row.fail(`component_of "${componentOf}" is not a designation`);
    return { ...rowRecordIdentifiers(row), componentOf, reason: row.oneOf('reason', COMPONENT_REASONS) };
  },
  encode: (r) => ({ ...recordKeyCells(r), component_of: r.componentOf, reason: r.reason }),
});
