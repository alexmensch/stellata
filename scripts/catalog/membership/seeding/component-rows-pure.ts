// The primaries' rows whose star is on another record: each one's lineage and identity rows, and the Gaia sources it leaves. See README.md#the-component-ledger.

import { cns5Gl } from '../../classic-ids/classic-ids-parse';
import { glDesignation } from '../../../sid/sid-pure';
import { identityRow, type IdentityRow } from '../../lineage/identity/identity-pure';
import { unshippedCandidates, unweighedCandidates, type RowDeriver, type UnshippedCandidate } from '../binding/binding-outcomes-pure';
import type { KeyedOutcome, OriginKeys } from '../membership-lineage-pure';
import type { SeededComponent } from './seed-rows-pure';
import { placeCells } from './seed-records-pure';

const NO_CELLS = { tyc: '', hip: '', hd: '', gl: '', gaia_source_id: '' };

export function componentRows(
  components: readonly SeededComponent[], derive: RowDeriver, keys: Pick<OriginKeys, 'tycho2' | 'cns5'>,
): { outcomes: KeyedOutcome[]; identity: IdentityRow[]; unshipped: UnshippedCandidate[] } {
  const rows = components.map((c) => {
    if (c.kind === 'cns5') {
      const gl = cns5Gl(c.row);
      return { key: keys.cns5(c.row.cns5), reason: c.reason, of: c.of, cells: { ...NO_CELLS, gl }, names: [glDesignation(gl)], derived: derive({ tyc: '', hip: '', gl }).derived };
    }
    const cells = { ...NO_CELLS, tyc: c.tyc, hd: String(c.hds[0]) };
    return { key: keys.tycho2(c.tyc), reason: 'every_hd' as const, of: c.of, cells, names: c.hds.map((hd) => `hd:${hd}`), derived: derive(placeCells({ tyc: c.tyc, hip: null })).derived };
  });
  return {
    outcomes: rows.flatMap(({ key, reason, of, derived }): KeyedOutcome[] => [
      { key, outcome: { kind: 'component', reason, designation: of } }, ...unweighedCandidates(key, derived),
    ]),
    identity: rows.map(({ key, cells, names }) => identityRow(key, cells, names)),
    unshipped: rows.flatMap(({ key, derived }) => unshippedCandidates(key, derived, null, 'component')),
  };
}
