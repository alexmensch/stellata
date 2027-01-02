// The catalogue rows the cohort answers for that found no record: each one's lineage and identity rows. See README.md#the-rows-it-lists.

import { lookupGlieseOwnRow, type GlieseIndex } from '../../gliese-parse-pure';
import { identityRow, type IdentityRow } from '../../lineage/identity/identity-pure';
import type { KeyedOutcome, OriginKeys } from '../membership-lineage-pure';
import type { ManifestRecord } from '../membership-manifest-tsv';
import { glDesignation } from '../../../sid/sid-pure';
import { printedGl } from './seed-records-pure';
import { cns5Gl } from '../../classic-ids/classic-ids-parse';
import type { CoveredCns5, V70aListed } from './v70a-cohort-pure';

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

/** README.md#the-cns5-rows-it-answers-for */
export function coveredRows(
  covered: readonly CoveredCns5[], keys: Pick<OriginKeys, 'cns5'>,
): { outcomes: KeyedOutcome[]; identity: IdentityRow[] } {
  const others = covered.filter(({ own }) => !own).map(({ row, seeded }) => ({ key: keys.cns5(row.cns5), gl: cns5Gl(row), seeded, sourceId: row.gaiaSourceId }));
  return {
    outcomes: others.map(({ key, gl, seeded, sourceId }) => ({ key, outcome: { kind: 'cns5-covered', gl, seeded, sourceId } })),
    identity: others.map(({ key, gl }) => identityRow(key, { tyc: '', hip: '', hd: '', gl, gaia_source_id: '' }, [glDesignation(gl)])),
  };
}
