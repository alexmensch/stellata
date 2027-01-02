import { describe, expect, it } from 'vitest';

import type { PrimaryTables } from '../../primaries/primaries-index-pure';
import type { SeedRow } from '../seeding/seed-rows-pure';
import { bindingReviewKey } from '../ledger-rows-pure';
import { bindingEvidence } from './binding-gate-pure';
import { deriveBinding, indexSimbadSources, rowGateEvidence, type BindingCandidates, type PositionEvidence } from './binding-derivation-pure';
import type { RowDeriver } from './binding-outcomes-pure';
import type { BindingDispositionRow } from './binding-review-dispositions-pure';
import { NO_MEASURED_POSITIONS } from './measured-positions-fixture';
import { settleBindings } from './settle-pure';

const seed = (tyc: string, hip = ''): SeedRow => ({ tyc, hip, hd: '', hr: '', gl: '', by: 'tycho2' });

/** Records by TYC, each HIP numbered alike: the sources its links name, the one its HIP's position does, and SIMBAD's for the HIP. */
function settle(
  links: Record<string, Partial<BindingCandidates>>, placed: Record<number, string> = {}, ofHip: Record<number, string> = {}, dispositions: Partial<BindingDispositionRow>[] = [],
) {
  const records = Object.keys(links).map((tyc) => seed(tyc, links[tyc].hip ?? placed[Number(tyc)] ?? ofHip[Number(tyc)] ? tyc : ''));
  const evidence = bindingEvidence(new Map(), null, { printed_hip: () => null, tycho2: () => null, gliese: () => null } as never, null);
  const positions: PositionEvidence = {
    ...NO_MEASURED_POSITIONS, keptNearHip: new Map(),
    placed: (hip) => (placed[hip] === undefined ? null : { sourceId: placed[hip], separationArcsec: 0.01 }),
  };
  const simbad = indexSimbadSources(new Map(Object.entries(ofHip).map(([hip, id]) => [id, { oid: 0, hip: Number(hip), tyc: null, gj: null }])), []);
  const derive: RowDeriver = (row, declined) => {
    const open = (id: string | null | undefined) => (id == null || declined?.has(id) ? null : id);
    const { tyc, hip, cns5, simbad: named } = links[row.tyc];
    const gate = rowGateEvidence(row, evidence, simbad, positions, declined);
    return { gate, derived: deriveBinding({ tyc: open(tyc), hip: open(hip), cns5: open(cns5), simbad: open(named) }, gate) };
  };
  const { rows, outcomes } = settleBindings({
    records, keyOf: (i) => records[i].tyc, derive, evidence, tables: { simbadBySourceId: new Map() } as unknown as PrimaryTables,
    dispositions: new Map(dispositions.map((d) => {
      const row = { hip: '', hd: '', gl: '', basis: 'pair_component', evidence: 'e', ...d } as BindingDispositionRow;
      return [bindingReviewKey(row), row];
    })),
  });
  return {
    ships: rows.map((r) => r.ships.value),
    yielded: outcomes.flatMap(({ key, outcome: o }) => (o.kind === 'yielded' ? [[key, o.sourceId, o.to]] : [])),
  };
}

describe('a source two records reach', () => {
  it('goes to the HIP that names it by the stronger evidence, each loser to its next', () => {
    expect(settle({ 1: { tyc: 'S', hip: 'S' }, 2: { tyc: 'S', simbad: 'T' } })).toEqual({ ships: ['S', 'T'], yielded: [['2', 'S', '1']] });
    expect(settle({ 1: { hip: 'S' }, 2: { tyc: 'S' } }, { 2: 'S' })).toEqual({ ships: [null, 'S'], yielded: [['1', 'S', '2']] });
  });

  it('is withheld from both where no HIP names it', () => {
    expect(settle({ 1: { tyc: 'S' }, 2: { tyc: 'S' } })).toEqual({ ships: [null, null], yielded: [] });
  });

  it('is not claimed by a record whose review ships another value, and is by one whose review keeps it', () => {
    const links = { 1: { tyc: 'S', hip: 'S' }, 2: { tyc: 'S' } };
    const review = (keep: string, of: Partial<BindingDispositionRow>) => settle(links, {}, {}, [{ derived_source_id: 'S', keep_source_id: keep, ...of }]);
    expect(review('', { tyc: '1', hip: '1' })).toEqual({ ships: [null, 'S'], yielded: [] });
    expect(review('S', { tyc: '2' })).toEqual({ ships: [null, 'S'], yielded: [['1', 'S', '2']] });
  });

  it('cites the record that ends up with it, not the one it was first left to', () => {
    // 1 leaves S to 2, whom only SIMBAD names it for; 3 reaches S by Gaia's HIP cross-match once 4 has taken T from it.
    expect(settle(
      { 1: { tyc: 'S' }, 2: { simbad: 'S' }, 3: { tyc: 'T', cns5: 'T', hip: 'S' }, 4: { hip: 'T' } }, { 4: 'T' }, { 2: 'S' },
    )).toEqual({ ships: [null, null, 'S', 'T'], yielded: [['1', 'S', '3'], ['2', 'S', '3'], ['3', 'T', '4']] });
  });
});
