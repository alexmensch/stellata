import { describe, expect, it } from 'vitest';

import { foldStageLines, paramsOf } from '../lineage/lineage-row-pure';
import { SEEDED_BRANCH, seededCodeCheck } from '../lineage/count-block-fixture';
import { makeStar, moving } from '../parse/star-fixture';
import { enterPhase } from '../record/record-phase';
import { COHERENCE_CODES, coherenceLineageLines, coherenceLineageRows } from './coherence-lineage-pure';
import type { CoherenceVerdict } from './system-coherence';

const stars = enterPhase('promoted', ['spine:1', 'spine:2', 'spine:3', 'spine:4'].map((originKey) => makeStar({ originKey, ciObserved: true })));
const verdicts: CoherenceVerdict[] = [
  {
    kind: 'moved', idx: 1, row: 'multiples:00001+0001-AB/B', outranked: [{ row: 'multiples:00002+0002-AC/C', pc: 61.5 }],
    from: { pc: 52, av: 0.1 }, to: { pc: 50, av: 0.05 }, moved: { x: 50, y: 0, z: 0, motion: moving(0) },
    photometry: { absmag: 3.9, ci: 0.6161, radiusFactor: 1.0412346 },
  },
  { kind: 'at-system-distance', idx: 2, row: 'multiples:00001+0001-AB/A', outranked: [] },
  { kind: 'unplaced', idx: 3, row: 'multiples:00003+0003-AB/A', outranked: [] },
];
const rows = [...coherenceLineageRows(verdicts, stars)];

describe('coherenceLineageRows', () => {
  it('writes each verdict\'s rows, citing the pair row read, and no-pair for every other record', () => {
    expect(rows.map((r) => [r.key, r.role, r.code, paramsOf(r), r.evidence])).toEqual([
      ['spine:1', 'outcome', 'coherence.no-pair', {}, []],
      ['spine:2', 'outcome', 'coherence.moved', { from_pc: '52.000000', to_pc: '50.000000' }, ['multiples:00001+0001-AB/B']],
      ['spine:2', 'outcome', 'coherence.moved.brightness', { absmag: '3.9000', av_from: '0.1000', av_to: '0.0500' }, []],
      ['spine:2', 'outcome', 'coherence.moved.colour', { ci: '0.6161' }, []],
      ['spine:2', 'outcome', 'coherence.moved.size', { factor: '1.041235' }, []],
      ['spine:2', 'refused', 'coherence.closer-pair', { pc: '61.500000' }, ['multiples:00002+0002-AC/C']],
      ['spine:3', 'outcome', 'coherence.unmoved.at-system-distance', {}, ['multiples:00001+0001-AB/A']],
      ['spine:4', 'outcome', 'coherence.unmoved.unplaced', {}, ['multiples:00003+0003-AB/A']],
    ]);
  });
});

it('writes no colour row where the colour is not measured, or the dust is the same', () => {
  const colourRows = (ciObserved: boolean, av: number) => {
    const [moved] = verdicts;
    if (moved.kind !== 'moved') throw new Error('the first verdict moves');
    const held = enterPhase('promoted', [makeStar({ originKey: 'spine:9', ciObserved })]);
    return [...coherenceLineageRows([{ ...moved, idx: 0, to: { ...moved.to, av } }], held)].filter((r) => r.code === 'coherence.moved.colour').length;
  };
  expect([colourRows(true, 0.05), colourRows(false, 0.05), colourRows(true, 0.1)]).toEqual([1, 0, 0]);
});

describe('the coherence count block', () => {
  const lines = coherenceLineageLines(verdicts, stars);

  it('keys every live code, zeros included, and no retired one', () => {
    const counts = foldStageLines(COHERENCE_CODES, lines);
    expect(Object.keys(counts)).toEqual(COHERENCE_CODES.live);
    expect(COHERENCE_CODES.live).toHaveLength(8);
    expect(counts['coherence.moved']).toBe(1);
  });

  it('a new code reaches the snapshot as a key, and fails the check until the snapshot is refreshed', () => {
    const { drift, refreshed } = seededCodeCheck(COHERENCE_CODES, lines);
    expect(drift.drifted).toBe(true);
    expect(drift.report).toContain(`coherence.${SEEDED_BRANCH}`);
    expect(refreshed.drifted).toBe(false);
  });
});
