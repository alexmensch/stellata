import { describe, expect, it } from 'vitest';

import { foldStageLines, paramsOf, sortLineageLines, stageLineageText } from '../lineage/lineage-row-pure';
import { SEEDED_BRANCH, seededCodeCheck } from '../lineage/count-block-fixture';
import { gaiaAstrometryRow } from '../sources/gaia-astrometry-fixture';
import { makeStar } from '../parse/star-fixture';
import { sourceRowRefText } from '../../util/sources/row-ref-pure';
import { RADIUS_FACTOR_PARAM_DECIMALS } from '../spectral/size-lineage-pure';
import { COHERENCE_CODES, coherenceFigures, coherenceLineageLines, coherenceLineageRows } from './coherence-lineage-pure';
import type { AnchorBasis, CoherenceAnchor, SystemVerdict } from './system-coherence';
import { enterPhase } from '../record/record-phase';

const stars = ['spine:1', 'spine:2', 'spine:3', 'spine:4', 'spine:5', 'spine:6'].map((originKey) => makeStar({ originKey }));
const gaia = gaiaAstrometryRow({});
const INHERITED: AnchorBasis = { tier: 'inherited' };
const anchor = (
  idx: number, o: Partial<Pick<CoherenceAnchor, 'memberWon' | 'precisionVetoed'>> = {},
  basis: AnchorBasis = { tier: 'gaia-clean', ref: gaia.ref },
): CoherenceAnchor => ({ ...basis, idx, memberWon: false, precisionVetoed: false, ...o });

describe('coherenceLineageRows', () => {
  it('writes not-applicable, with no params or evidence, for every record no system decided', () => {
    const rows = [...coherenceLineageRows([], enterPhase('promoted', stars.slice(0, 2)))];
    expect(rows).toEqual(['spine:1', 'spine:2'].map((key) => ({
      stage: 'coherence', key, role: 'outcome', code: 'coherence.not-applicable', params: '', evidence: [],
    })));
  });

  it('writes every verdict a code the writer accepts', () => {
    const verdicts: SystemVerdict[] = [
      {
        kind: 'coherent', ownSigmaPc: new Map(), root: '00001+0001', anchor: anchor(0), anchorPc: 50,
        members: [
          { kind: 'snapped', idx: 1, fromPc: 52, toPc: 50, toAbsmag: 3.9, radiusFactor: 1.04 },
          { kind: 'at-anchor-distance', idx: 2 },
          { kind: 'significant-depth', idx: 3, gapPc: 9, sigmaPc: 1 },
          { kind: 'wide-gap', idx: 4, gapPc: 30 },
          { kind: 'member-unplaced', idx: 5 },
        ],
      },
      { kind: 'anchor-inconsistent', ownSigmaPc: new Map(), root: '00002+0002', anchor: anchor(1), anchorPc: 1686, parallaxPc: 534, sigmaPc: 210, members: [2] },
      { kind: 'anchor-unplaced', ownSigmaPc: new Map(), root: '00003+0003', anchor: anchor(3, {}, INHERITED), members: [4] },
    ];
    const rows = [...coherenceLineageRows(verdicts, enterPhase('promoted', stars))];
    expect(rows.map((r) => [r.key, r.code])).toEqual([
      ['spine:1', 'coherence.anchor.anchor-won'],
      ['spine:2', 'coherence.snapped'],
      ['spine:2', 'coherence.brightness.held'],
      ['spine:2', 'coherence.size.rescaled'],
      ['spine:2', 'coherence.anchor.inconsistent.anchor-won'],
      ['spine:3', 'coherence.unmoved.at-anchor-distance'],
      ['spine:3', 'coherence.kept.anchor-inconsistent'],
      ['spine:4', 'coherence.kept.significant-depth'],
      ['spine:4', 'coherence.anchor.unplaced.anchor-won'],
      ['spine:5', 'coherence.kept.wide-gap'],
      ['spine:5', 'coherence.kept.anchor-unplaced'],
      ['spine:6', 'coherence.kept.member-unplaced'],
    ]);
    const lines = sortLineageLines(coherenceLineageLines(verdicts, enterPhase('promoted', stars)));
    expect(() => stageLineageText(COHERENCE_CODES, lines)).not.toThrow();
  });

  it('names a snapped record\'s anchor, tier and both distances, and cites the anchor\'s row', () => {
    const [snapped] = coherenceLineageRows([{
      kind: 'coherent', ownSigmaPc: new Map(), root: '02318+8916', anchor: anchor(1, { memberWon: true }), anchorPc: 137.233,
      members: [{ kind: 'snapped', idx: 0, fromPc: 132.626, toPc: 137.233, toAbsmag: 3.1, radiusFactor: 0.97 }],
    }], enterPhase('promoted', stars.slice(0, 2)));
    expect(snapped.key).toBe('spine:1');
    expect(paramsOf(snapped)).toEqual({
      root: '02318+8916', anchor: 'spine:2', anchor_tier: 'gaia-clean', from_pc: '132.626', to_pc: '137.233',
    });
    expect(snapped.evidence).toEqual([sourceRowRefText(gaia.ref)]);
  });

  it('writes the absmag and radius factor the verdict ships, uncited, after the snapped row', () => {
    const [, held, rescaled] = coherenceLineageRows([{
      kind: 'coherent', ownSigmaPc: new Map(), root: '00001+0001', anchor: anchor(1), anchorPc: 100,
      members: [{ kind: 'snapped', idx: 0, fromPc: 10, toPc: 100, toAbsmag: 0, radiusFactor: 10 }],
    }], enterPhase('promoted', stars.slice(0, 2)));
    expect([held.code, rescaled.code]).toEqual(['coherence.brightness.held', 'coherence.size.rescaled']);
    expect(paramsOf(held)).toEqual({ root: '00001+0001', absmag: '0.0000' });
    expect(paramsOf(rescaled)).toEqual({ root: '00001+0001', factor: (10).toFixed(RADIUS_FACTOR_PARAM_DECIMALS) });
    expect([held.evidence, rescaled.evidence]).toEqual([[], []]);
  });

  it('codes the anchor row by how the anchor was picked, a veto over the member that lost it', () => {
    const picks = [{ memberWon: true }, {}, { precisionVetoed: true }];
    const verdict = (kind: SystemVerdict['kind'], a: CoherenceAnchor): SystemVerdict => {
      switch (kind) {
        case 'coherent': return { kind, ownSigmaPc: new Map(), root: '00001+0001', anchor: a, anchorPc: 50, members: [] };
        case 'anchor-inconsistent': return { kind, ownSigmaPc: new Map(), root: '00001+0001', anchor: a, anchorPc: 50, parallaxPc: 9, sigmaPc: 1, members: [] };
        case 'anchor-unplaced': return { kind, ownSigmaPc: new Map(), root: '00001+0001', anchor: a, members: [] };
      }
    };
    const code = (kind: SystemVerdict['kind']) => picks.map((o) => [...coherenceLineageRows(
      [verdict(kind, anchor(0, o))], enterPhase('promoted', stars.slice(0, 1)),
    )][0].code);
    expect(code('coherent')).toEqual(['coherence.anchor.member-won', 'coherence.anchor.anchor-won', 'coherence.anchor.precision-vetoed']);
    expect(code('anchor-inconsistent')).toEqual([
      'coherence.anchor.inconsistent.member-won', 'coherence.anchor.inconsistent.anchor-won',
      'coherence.anchor.inconsistent.precision-vetoed',
    ]);
    expect(code('anchor-unplaced')).toEqual([
      'coherence.anchor.unplaced.member-won', 'coherence.anchor.unplaced.anchor-won',
      'coherence.anchor.unplaced.precision-vetoed',
    ]);
    const [anchorRow] = coherenceLineageRows([{
      kind: 'coherent', ownSigmaPc: new Map(), root: '00001+0001', anchor: anchor(0, { memberWon: true }), anchorPc: 50, members: [],
    }], enterPhase('promoted', stars.slice(0, 1)));
    expect(paramsOf(anchorRow)).toEqual({ root: '00001+0001', tier: 'gaia-clean', anchor_pc: '50' });
  });

  it('writes own_sigma_pc on each decided row whose record has a parallax, and nowhere else', () => {
    const ownSigmaPc = new Map([[0, 0.25], [2, 0]]);
    const rows = [...coherenceLineageRows([
      {
        kind: 'coherent', ownSigmaPc, root: '00001+0001', anchor: anchor(0), anchorPc: 50,
        members: [{ kind: 'significant-depth', idx: 1, gapPc: 9, sigmaPc: 1 }, { kind: 'at-anchor-distance', idx: 2 }],
      },
    ], enterPhase('promoted', stars.slice(0, 4)))];
    expect(rows.map((r) => [r.key, paramsOf(r).own_sigma_pc])).toEqual([
      ['spine:1', '0.25'], ['spine:2', undefined], ['spine:3', '0'], ['spine:4', undefined],
    ]);
  });

  it('cites nothing for an inherited anchor', () => {
    const rows = [...coherenceLineageRows([{
      kind: 'anchor-unplaced', ownSigmaPc: new Map(), root: '00003+0003', anchor: anchor(0, {}, INHERITED), members: [1],
    }], enterPhase('promoted', stars.slice(0, 2)))];
    expect(rows.map((r) => r.evidence)).toEqual([[], []]);
  });
});

describe('the coherence count block', () => {
  const verdicts: SystemVerdict[] = [{
    kind: 'coherent', ownSigmaPc: new Map(), root: '00001+0001', anchor: anchor(0, { memberWon: true }), anchorPc: 50,
    members: [{ kind: 'snapped', idx: 1, fromPc: 52, toPc: 50, toAbsmag: 3.9, radiusFactor: 1.04 }],
  }];
  const lines = coherenceLineageLines(verdicts, enterPhase('promoted', stars.slice(0, 3)));

  it('keys every live code, zeros included, and no retired one', () => {
    const counts = foldStageLines(COHERENCE_CODES, lines);
    expect(Object.keys(counts)).toEqual(COHERENCE_CODES.live);
    expect(counts).toMatchObject({
      'coherence.anchor.member-won': 1, 'coherence.snapped': 1, 'coherence.brightness.held': 1, 'coherence.size.rescaled': 1, 'coherence.not-applicable': 1, 'coherence.kept.wide-gap': 0,
    });
    expect(Object.keys(counts)).not.toContain('coherence.anchor');
    expect(coherenceFigures(counts)).toEqual({
      systems: 1, repositioned: 1, memberAnchorWins: 1, precisionVetoed: 0, depthKept: 0, anchorInconsistent: 0,
    });
  });

  it('a new code reaches the snapshot as a key, and fails the check until the snapshot is refreshed', () => {
    const { drift, refreshed } = seededCodeCheck(COHERENCE_CODES, lines);
    expect(drift.drifted).toBe(true);
    expect(drift.report).toContain(`coherence.${SEEDED_BRANCH}`);
    expect(refreshed.drifted).toBe(false);
  });
});
