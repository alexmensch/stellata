import { describe, expect, it } from 'vitest';

import type { SystemNode } from '../../../src/catalog-format/system-membership/system-membership-format';
import { SEEDED_BRANCH, seededCodeCheck } from '../lineage/count-block-fixture';
import { foldStageLines, paramsOf } from '../lineage/lineage-row-pure';
import { enterPhase } from '../record/record-phase';
import type { ClaimVerdict, RecordGroup } from './binary-flags-pure';
import {
  MULTIPLICITY_CODES, multiplicityLineageLines, multiplicityLineageRows, type MultiplicityDecisions,
} from './multiplicity-lineage-pure';

const r = (record: number): SystemNode => ({ kind: 'record', record });
const wds: RecordGroup = { id: '07346+3153', members: [1, 0, 2] };
const castor: RecordGroup = { id: '07346+3153', members: [0, 3] };
const curated: RecordGroup = { id: null, members: [5, 6] };
const optical: RecordGroup = { id: '18000+1000', members: [7, 8] };
const OTHER_PAIR = 'multiples:18000+1000-AB/B';
const PAIR = 'multiples:07346+3153-AB/B';

// 0–3 one system: 0 at A, 1 and 4 a geometric pair under B, 2 at the WDS root, 3 a CCDM extra.
// 5–6 a curated double; 7–8 an optical CCDM pair; 9 an eclipsing pair; 10 nothing; 11 in a WDS id set aside.
const decisions: MultiplicityDecisions = {
  claims: [
    { kind: 'claimed', claimant: 'geometric', record: 1, group: { id: null, members: [1, 4] } },
    { kind: 'claimed', claimant: 'ccdm', record: 0, group: castor },
    { kind: 'claimed', claimant: 'ccdm', record: 5, group: curated },
    { kind: 'optical', claimant: 'ccdm', record: 7, group: optical },
    { kind: 'claimed', claimant: 'pair-variable', record: 9, group: { id: null, members: [9] } },
    { kind: 'group-claimed', claimant: 'renderable-companion', record: 2, holder: 1, group: wds },
  ] satisfies ClaimVerdict[],
  systems: [
    {
      sources: ['wds', 'ccdm', 'geometric'],
      root: {
        kind: 'group', component: null,
        children: [
          { kind: 'group', component: 'AB', children: [r(0), { kind: 'group', component: null, children: [r(1), r(4)] }] },
          r(2), r(3),
        ],
      },
    },
    { sources: ['ccdm'], root: { kind: 'group', component: null, children: [r(5), r(6)] } },
  ],
  routes: new Map([
    [0, { kind: 'wds', wdsId: '07346+3153', component: 'A', pairs: [PAIR] }],
    [1, { kind: 'wds', wdsId: '07346+3153', component: 'B', pairs: [PAIR] }],
    [2, { kind: 'wds', wdsId: '07346+3153', component: null, pairs: [PAIR] }],
    [3, { kind: 'ccdm', group: castor }],
    [4, { kind: 'geometric', partner: 1 }],
    [5, { kind: 'ccdm', group: curated }],
    [6, { kind: 'ccdm', group: curated }],
  ]),
  refusals: [
    { kind: 'ccdm-optical', record: 7, group: optical },
    { kind: 'ccdm-optical', record: 8, group: optical },
    { kind: 'wds-alone', record: 9, wdsId: '18000+1000', pairs: [OTHER_PAIR] },
    { kind: 'ccdm-alone', record: 9, group: { id: '18001+1001', members: [9] } },
    { kind: 'wds-identity', record: 11, wdsId: '18000+1000', pairs: [OTHER_PAIR] },
  ],
};
const records = enterPhase('sorted', Array.from({ length: 12 }, (_, i) => ({
  originKey: `i259:${i}`, hip: 100 + i, gcvsName: i === 9 ? 'Algol' : null,
})));
const rows = [...multiplicityLineageRows(decisions, records)];
const of = (i: number) => rows.filter((row) => row.key === `i259:${i}`).map((row) => [row.code.replace('multiplicity.', ''), paramsOf(row), row.evidence]);

describe('multiplicityLineageRows', () => {
  const system = 'i259:0';

  it('names the winning claimant, the group it won and the cross-reference rows a CCDM claim rests on', () => {
    expect(of(0)).toEqual([
      ['primary.ccdm', { ccdm_id: '07346+3153' }, ['i259:3', 'i239-ccdm:100', 'i239-ccdm:103']],
      ['system.wds', { system, position: 'root > AB', wds_id: '07346+3153', component: 'A' }, [PAIR]],
    ]);
    expect(of(9)).toEqual([
      ['primary.pair-variable', { gcvs: 'Algol' }, []],
      ['system.wds-alone', { wds_id: '18000+1000' }, [OTHER_PAIR]],
      ['system.ccdm-alone', { ccdm_id: '18001+1001' }, ['i239-ccdm:109']],
      ['system.none', {}, []],
    ]);
  });

  it('writes a claim passed over beside the holder that won the group', () => {
    expect(of(2)).toEqual([
      ['primary.group-claimed', { claimant: 'renderable-companion', holder: 'i259:1', wds_id: '07346+3153' }, ['i259:1', 'i259:0']],
      ['primary.none', {}, []],
      ['system.wds', { system, position: 'root', wds_id: '07346+3153' }, [PAIR]],
    ]);
  });

  it('names an unlabelled group in a position by its first record', () => {
    expect(of(4)).toEqual([
      ['primary.none', {}, []],
      ['system.geometric', { system, position: 'root > AB > [i259:1]' }, ['i259:1']],
    ]);
  });

  it('gives a curated double no CCDM id and cites no CCDM row', () => {
    expect(of(5)).toEqual([
      ['primary.ccdm', {}, ['i259:6']],
      ['system.ccdm', { system: 'i259:5', position: 'root' }, ['i259:6']],
    ]);
  });

  it('writes what each gate set aside', () => {
    const evidence = ['i259:8', 'i239-ccdm:107', 'i239-ccdm:108'];
    expect(of(7)).toEqual([
      ['primary.optical', { ccdm_id: '18000+1000' }, evidence],
      ['system.ccdm-optical', { ccdm_id: '18000+1000' }, evidence],
      ['primary.none', {}, []], ['system.none', {}, []],
    ]);
    expect(of(11)).toEqual([['system.wds-identity', { wds_id: '18000+1000' }, [OTHER_PAIR]], ['primary.none', {}, []], ['system.none', {}, []]]);
  });

  it('writes the rows no fixture record above carries: a drawn-pair claim, a lent pair, an ambiguous WDS id', () => {
    const only = (over: Partial<MultiplicityDecisions>) =>
      [...multiplicityLineageRows({ claims: [], systems: [], routes: new Map(), refusals: [], ...over }, records)]
        .filter((row) => !/not-applicable|none$/.test(row.code)).map((row) => [row.key, row.code, paramsOf(row), row.evidence]);
    expect(only({
      claims: [{ kind: 'claimed', claimant: 'renderable-companion', record: 1, group: wds }],
      refusals: [
        { kind: 'geometric-lent', record: 3, partner: 4 },
        { kind: 'wds-ambiguous', record: 5, wdsId: '18000+1000', pairs: [OTHER_PAIR] },
        { kind: 'wds-token-conflict', record: 6, wdsId: '18000+1000', component: 'C', pairs: [OTHER_PAIR] },
      ],
    })).toEqual([
      ['i259:1', 'multiplicity.primary.renderable-companion', { wds_id: '07346+3153' }, ['i259:0', 'i259:2']],
      ['i259:3', 'multiplicity.system.geometric-lent', {}, ['i259:4']],
      ['i259:5', 'multiplicity.system.wds-ambiguous', { wds_id: '18000+1000' }, [OTHER_PAIR]],
      ['i259:6', 'multiplicity.system.wds-token-conflict', { wds_id: '18000+1000', component: 'C' }, [OTHER_PAIR]],
    ]);
  });

  it('throws on a pair variable with no GCVS name, a CCDM member with no HIP and a drawn group with no WDS id', () => {
    const without = enterPhase('sorted', records.map((rec) => ({ ...rec, hip: null, gcvsName: null })));
    const claim = (claimant: ClaimVerdict['claimant'], group: RecordGroup) => () =>
      [...multiplicityLineageRows({ claims: [{ kind: 'claimed', claimant, record: 0, group }], systems: [], routes: new Map(), refusals: [] }, without)];
    expect(claim('pair-variable', { id: null, members: [0] })).toThrow(/i259:0 has no GCVS name/);
    expect(claim('ccdm', castor)).toThrow(/i259:0 has no HIP/);
    expect(claim('renderable-companion', { id: null, members: [0, 1] })).toThrow(/i259:0 has no WDS id/);
  });

  it('gives every record one primary and one system outcome, or not-applicable alone', () => {
    expect(of(10)).toEqual([['not-applicable', {}, []]]);
    for (let i = 0; i < records.length; i++) {
      const outcomes = rows.filter((row) => row.key === `i259:${i}` && row.role === 'outcome').map((row) => row.code.split('.')[1]);
      expect(outcomes, `record ${i}`).toEqual(i === 10 ? ['not-applicable'] : ['primary', 'system']);
    }
  });

  it('throws on a system record with no route, and on a route into no system', () => {
    expect(() => [...multiplicityLineageRows({ ...decisions, claims: [], routes: new Map() }, records)]).toThrow(/i259:0 is in a system by no route/);
    expect(() => [...multiplicityLineageRows({ ...decisions, systems: [] }, records)]).toThrow(/i259:0 has a route into no system/);
  });
});

describe('the multiplicity count block', () => {
  const lines = multiplicityLineageLines(decisions, records);

  it('keys every code, zeros included', () => {
    const counts = foldStageLines(MULTIPLICITY_CODES, lines);
    expect(Object.keys(counts)).toEqual([...MULTIPLICITY_CODES.codes]);
    expect(counts['multiplicity.primary.ccdm']).toBe(2);
    expect(counts['multiplicity.system.wds-ambiguous']).toBe(0);
  });

  it('a new code reaches the snapshot as a key, and fails the check until the snapshot is refreshed', () => {
    const { drift, refreshed } = seededCodeCheck(MULTIPLICITY_CODES, lines);
    expect(drift.report).toContain(`multiplicity.${SEEDED_BRANCH}`);
    expect(refreshed.drifted).toBe(false);
  });
});
