// Each V/70A row no record answers to, by its number or as the row that founds it, with the cohort's reason: its lineage and identity rows. See README.md#the-rows-it-lists.

import { lookupGlieseOwnRow, type GlieseIndex } from '../../gliese-parse-pure';
import { identityRow, type IdentityRow } from '../../lineage/identity/identity-pure';
import type { KeyedOutcome, OriginKeys } from '../membership-lineage-pure';
import type { ManifestRecord } from '../membership-manifest-tsv';
import { glDesignation } from '../../../sid/sid-pure';
import { printedGl } from './seed-records-pure';
import type { V70aListed } from './v70a-cohort-pure';

export function listedRows(
  listed: readonly V70aListed[], records: readonly Pick<ManifestRecord, 'gl' | 'originKey'>[], gliese: GlieseIndex, keys: Pick<OriginKeys, 'v70a'>,
): { outcomes: KeyedOutcome[]; identity: IdentityRow[] } {
  const answered = new Set(records.flatMap(({ gl }) => lookupGlieseOwnRow(gliese, gl)?.ref.row ?? []));
  const founding = new Set(records.map(({ originKey }) => originKey));
  const unanswered = listed.filter(({ row }) => !answered.has(row.ref.row) && !founding.has(keys.v70a(row.ref.row)));
  return {
    outcomes: unanswered.map(({ row, reason, evidence }) => ({
      key: keys.v70a(row.ref.row), outcome: { kind: 'v70a-listed', reason, name: row.name, comp: row.comp, evidence },
    })),
    identity: unanswered.map(({ row }) => identityRow(
      keys.v70a(row.ref.row), { tyc: '', hip: '', hd: '', gl: printedGl(row), gaia_source_id: '' }, [glDesignation(printedGl(row))])),
  };
}
