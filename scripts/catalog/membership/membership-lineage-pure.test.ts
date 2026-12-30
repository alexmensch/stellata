import { describe, expect, it } from 'vitest';

import type { IdentityRow } from '../lineage/identity/identity-pure';
import { componentsOfBindingLineage, identityLookup, labelRemovalOf, membershipLineageRow, multiplesComponentJoin } from './membership-lineage-pure';
import { paramsOf, type LineageRow } from '../lineage/lineage-row-pure';
import type { MergeDivergenceRow } from './ledger-rows-pure';

describe('labelRemovalOf', () => {
  const ledgerRow = (divergence: MergeDivergenceRow['divergence'], evidence: string): MergeDivergenceRow =>
    ({ tyc: null, hip: 109980, hd: null, gl: 'GJ 854', gaiaSourceId: null, divergence, cells: 'gl', derived: 'GJ 854', evidence });

  it('reads a move and a renumbering back, and nothing from a fill, a holder or a queued row', () => {
    expect(labelRemovalOf(ledgerRow('derived_only', 'held; cns5-source; from spine:297388'))).toEqual({ cell: 'gl', value: 'GJ 854' });
    expect(labelRemovalOf(ledgerRow('renumbered', 'ships Gl 836.9A; cns5-hip'))).toEqual({ cell: 'gl', value: 'Gl 836.9A' });
    expect(labelRemovalOf(ledgerRow('unlinked', 'tyc+hip | gl; leaves GJ 1017; disposed; onto 8030-1173-1; v70a 506.5"')))
      .toEqual({ cell: 'gl', value: 'GJ 1017' });
    expect(labelRemovalOf(ledgerRow('unlinked', 'tyc+hip | gl; v70a-none; v70a 506.5"'))).toBeNull();
    for (const evidence of ['free; cns5-source', 'held; cns5-source', 'held; close-pair-held', 'free; no-rule']) {
      expect(labelRemovalOf(ledgerRow('derived_only', evidence))).toBeNull();
    }
    expect(labelRemovalOf(ledgerRow('differs', 'held; cns5-source; from spine:1'))).toBeNull();
  });
});

const identity = (key: string, hip: string): IdentityRow =>
  ({ key, tyc: '', hip, hd: '', gl: '', gaia_source_id: '', designations: [] });

describe('identityLookup', () => {
  it('answers from the current build, reading the baseline only for a key the build lacks, once', () => {
    let reads = 0;
    const lookup = identityLookup([identity('spine:1', '10')], () => {
      reads++;
      return [identity('spine:1', '99'), identity('spine:2', '20')];
    });
    expect(lookup('spine:1')?.hip).toBe('10');
    expect(reads).toBe(0);
    expect(lookup('spine:2')?.hip).toBe('20');
    expect(lookup('spine:3')).toBeUndefined();
    expect(reads).toBe(1);
  });
});

describe('multiplesComponentJoin', () => {
  it('names the multiples components on the key\'s HIP, empty for a key with none', () => {
    const join = multiplesComponentJoin(
      identityLookup([identity('spine:1', '10'), identity('spine:2', '')], () => []),
      [{ systemId: '00057+4549', comp: 'A', hip: 10 }, { systemId: '00057+4549', comp: 'B', hip: 10 }],
    );
    expect(join.of('spine:1')).toBe('00057+4549/A|00057+4549/B');
    expect(join.of('spine:2')).toBe('');
    expect(join.of('spine:9')).toBe('');
  });
});

describe('componentsOfBindingLineage', () => {
  const row = (key: string, code: string, params: string): LineageRow =>
    ({ stage: 'component-binding', key, role: 'outcome', code, params, evidence: [] });

  it('reads each component binding a HIP, own or inherited, off its key and params', () => {
    expect(componentsOfBindingLineage([
      row('multiples:00057+4549-AB/A', 'component-binding.hip.own', '{"hip":"hip:10"}'),
      row('multiples:00057+4549-AB/B', 'component-binding.hip.inherited.partner', '{"from":"A","hip":"hip:10"}'),
      row('multiples:00057+4549-AB/B', 'component-binding.gaia.own', '{"gaia":"7"}'),
      row('multiples:00058+0000-AB/A', 'component-binding.hip.unbound', ''),
    ])).toEqual([
      { systemId: '00057+4549-AB', comp: 'A', hip: 10 },
      { systemId: '00057+4549-AB', comp: 'B', hip: 10 },
    ]);
  });
});

describe('a placement row', () => {
  const placement = { kind: 'placement', subject: 'spine', sourceId: '7', separationArcsec: 0.02, gMag: 7.008, vMag: null, over: null, refused: null } as const;

  it('omits the magnitudes and the displaced source it has none of', () => {
    const row = membershipLineageRow({ key: 'k', outcome: placement });
    expect(row.code).toBe('membership.binding.position-placement');
    expect(paramsOf(row)).toEqual({ source_id: '7', separation_arcsec: '0.020', g_mag: '7.008' });
  });

  it('names the gate on a refusal, under the addition\'s own code', () => {
    const row = membershipLineageRow({ key: 'k', outcome: { ...placement, subject: 'addition', over: '8', refused: 'mag' } });
    expect(row.code).toBe('membership.addition-binding.position-placement-refused');
    expect(paramsOf(row)).toEqual({ source_id: '7', separation_arcsec: '0.020', g_mag: '7.008', over: '8', refused: 'mag' });
  });
});
