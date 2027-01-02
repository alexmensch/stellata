import { describe, expect, it } from 'vitest';

import { diffLineage } from '../lineage-diff-pure';
import { encodeLineageLine, sortLineageLines, type LineageLine } from '../lineage-row-pure';
import { identityRow, type IdentityRow } from './identity-pure';
import { refoundedLines, refoundingOf } from './refounding-pure';

const identity = (key: string, tyc: string, designations: string[] = []): IdentityRow =>
  identityRow(key, { tyc, hip: '', hd: '', gl: '', gaia_source_id: '' }, designations);
const line = (key: string, code: string, params = '', evidence: string[] = []): LineageLine =>
  encodeLineageLine({ stage: 's', key, role: 'outcome', code, params, evidence }) as LineageLine;

describe('refoundingOf', () => {
  it('names each old-keyed record\'s new key by what its identity row states, and no other record\'s', () => {
    const before = [identity('spine:2', '', ['sol:sun']), identity('spine:4', '1-1-1', ['hd:1']), identity('iv25:3-3-1', '3-3-1'), identity('i239:5', '4-4-1')];
    const current = [identity('cns5:0', '', ['sol:sun']), identity('i259:1-1-1', '1-1-1', ['hd:1']), identity('i259:3-3-1', '3-3-1'), identity('i259:4-4-1', '4-4-1')];
    const { keys, unmatched } = refoundingOf(before, current);
    expect(unmatched).toBe(0);
    expect([...keys]).toEqual([['spine:2', 'cns5:0'], ['spine:4', 'i259:1-1-1'], ['iv25:3-3-1', 'i259:3-3-1']]);
  });

  it('leaves the old key on a record whose identity changed, or that two records on either side match', () => {
    const before = [identity('spine:4', '1-1-1', ['hd:1']), identity('spine:5', '2-2-1'), identity('spine:6', '2-2-1'), identity('spine:7', '5-5-1')];
    const current = [identity('i259:1-1-1', '1-1-1', ['hd:9']), identity('i259:2-2-1', '2-2-1'), identity('i259:5-5-1', '5-5-1'), identity('x:1', '5-5-1')];
    const { keys, unmatched } = refoundingOf(before, current);
    expect([keys.size, unmatched]).toEqual([0, 4]);
  });
});

describe('refoundedLines', () => {
  const refounding = new Map([['spine:4', 'i259:1-1-1'], ['spine:40', 'cns5:7']]);
  const baseline = sortLineageLines([
    line('iv25:3-3-1', 's.a', '', ['spine:40']), line('gaia-dr3:5', 's.a'), line('spine:4', 's.a'),
    line('spine:40', 's.b', '{"record":"spine:4"}'), line('spine:9', 's.a'),
  ]);

  it('rewrites keys, params and evidence, in lineage order', () => {
    const out = [...refoundedLines(() => baseline, refounding)];
    expect(out).toEqual(sortLineageLines([
      line('iv25:3-3-1', 's.a', '', ['cns5:7']), line('gaia-dr3:5', 's.a'), line('i259:1-1-1', 's.a'),
      line('cns5:7', 's.b', '{"record":"i259:1-1-1"}'), line('spine:9', 's.a'),
    ]));
  });

  it('stops citing the row a record is now founded on', () => {
    const cited = [line('spine:4', 's.a', '', ['i259:1-1-1', 'i239:5'])];
    expect([...refoundedLines(() => cited, refounding)]).toEqual([line('i259:1-1-1', 's.a', '', ['i239:5'])]);
  });

  it('leaves the diff only what else changed', () => {
    const current = sortLineageLines([
      line('iv25:3-3-1', 's.a', '', ['cns5:7']), line('gaia-dr3:5', 's.a'), line('i259:1-1-1', 's.c'),
      line('cns5:7', 's.b', '{"record":"i259:1-1-1"}'),
    ]);
    expect(diffLineage(refoundedLines(() => baseline, refounding), current).map(({ kind, key }) => [kind, key]))
      .toEqual([['changed', 'i259:1-1-1'], ['removed', 'spine:9']]);
  });
});
