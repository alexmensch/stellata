import { describe, expect, it } from 'vitest';

import { SEEDED_BRANCH, seededCodeCheck } from '../catalog/lineage/count-block-fixture';
import { foldStageLines, sortLineageLines, stageLineageText } from '../catalog/lineage/lineage-row-pure';
import { blankPair, orb6Entry, wdsPair } from '../wds/wds-fixture';
import { companionEntry } from './load/coincident/coincident-companions-pure';
import { mscOrbit } from './load/load-fixture';
import { nssRow } from './orbits/nss-fixture';
import { subResolutionPair } from './load/subdivide-pure';
import { codeEffects } from '../catalog/lineage/reason-codes/reason-codes-pure';
import { judged } from './optical/evidence-fixture';
import { DISAGREE_TAGS, OPTICAL_VIA, type Judgement } from './optical/witnesses-pure';
import { PAIRS_CODES, pairParams, pairsIdentity, pairsLineageLines, pairsLineageRows, type PairDecisions } from './pairs-lineage-pure';
import type { DecomposedPair } from './resolve/components-pure';
import { decomposed } from './resolve/resolve-fixture';

const GAIA = '4000000000000000001';

const kept = decomposed(wdsPair({ wdsId: '00001+0001', discoverer: 'STF   1', components: 'AB' }), {
  primary: { gaiaSourceId: GAIA, hip: 71683 }, secondary: { gaiaSourceId: null, hip: null },
});
const rescued = { ...blankPair('00002+0002', 'BU    2'), components: 'AB' };
const placeless = decomposed(rescued, { primary: { gaiaSourceId: null }, secondary: { gaiaSourceId: null } });
const orphanEntry = orb6Entry({ wdsId: '00003+0003', discoverer: 'HO    3', components: 'Aa,Ab' });
const orphan = subResolutionPair(orphanEntry.origin, '00003+0003', 'HO    3', 'Aa,Ab', null);
const msc = decomposed(subResolutionPair(
  mscOrbit({ wdsId: '00004+0004', syst: 'Aab,Ac' }).origin, '00004+0004', 'MSC', 'Aa,Ab', null,
));
const nss = decomposed(subResolutionPair(nssRow({ sourceId: GAIA }).origin, '00005+0005', 'GNSS', 'Aa,Ab', null));
const duplicate = wdsPair({ wdsId: '17247-3412', discoverer: 'WSI  62', components: 'CD' });
const mergedInto = wdsPair({ wdsId: '00010+0010', discoverer: 'BAL   1', components: 'AB' });
const merged = wdsPair({ wdsId: '00010+0010', discoverer: 'DAM   1', components: 'AC' });
const oneStar = {
  verdict: { wdsId: '00010+0010', first: companionEntry('AB')!, second: companionEntry('AC')!, verdict: 'one-star', magnitudesFrom: 'first', reason: 'why' }, dropped: merged, kept: mergedInto,
} as const;
const donor = blankPair('00003+0003', 'HO    3');

const decisions: PairDecisions = {
  wdsRowFates: {
    wdsDedup: [{ row: duplicate, outcome: 'dropped' }, { row: kept.pair, outcome: 'kept' }],
    mergedEntries: [oneStar],
    blankRescue: [
      { row: blankPair('00002+0002', 'BU    2'), outcome: 'rescued' },
      { row: blankPair('00006+0006'), outcome: 'deferred' },
      { row: donor, outcome: 'donor', donatedTo: [orphan] },
      { row: blankPair('00007+0007'), outcome: 'enumerated' },
    ],
  },
  optical: {
    optical: new Map([[kept, judged('gaia_pair_kept')], [placeless, judged('magnitude_kept')], [msc, judged('fitting_orbit_kept')], [nss, judged('separation_rejected')]]),
  },
  multiples: { placed: [kept, msc], droppedNoPosition: [placeless], rows: [] },
};

describe('pairParams', () => {
  it('names each side\'s letter and both its ids', () => {
    const both = decomposed(kept.pair, { primary: { gaiaSourceId: GAIA, hip: 1 }, secondary: { gaiaSourceId: '5', hip: 2 } });
    expect(JSON.stringify(pairParams(both))).toBe(
      `{"primary":"A","primary_gaia":"${GAIA}","primary_hip":"hip:1","secondary":"B","secondary_gaia":"5","secondary_hip":"hip:2"}`,
    );
  });
});

describe('pairsLineageRows', () => {
  it('writes a row per decided pair row, keyed on the row that founded it', () => {
    expect([...pairsLineageRows(decisions)].map((r) => [r.key, r.code, r.params, r.evidence])).toEqual([
      ['wds:17247-3412/WSI  62/CD', 'pairs.duplicate-row', '', []],
      ['wds:00010+0010/DAM   1/AC', 'pairs.one-star', '', ['multiples:00010+0010-AB/B']],
      ['wds:00006+0006/TST   1/', 'pairs.blank-deferred', '', []],
      ['wds:00003+0003/HO    3/', 'pairs.blank-donor', '', ['orb6:00003+0003/HO    3/Aa,Ab']],
      ['wds:00007+0007/TST   1/', 'pairs.blank-enumerated', '', []],
      [
        'wds:00001+0001/STF   1/AB', 'pairs.optical.gaia-pair-kept',
        `{"primary":"A","primary_gaia":"${GAIA}","primary_hip":"hip:71683","secondary":"B"}`, [],
      ],
      ['wds:00002+0002/BU    2/', 'pairs.optical.magnitude-kept', '{"primary":"A","secondary":"B"}', []],
      ['msc-orbits:00004+0004/Aab,Ac', 'pairs.optical.fitting-orbit-kept', '{"primary":"Aa","primary_gaia":"0","secondary":"Ab","secondary_gaia":"0"}', []],
      [`gaia-dr3-nss:${GAIA}`, 'pairs.rejected.separation', '{"primary":"Aa","primary_gaia":"0","secondary":"Ab","secondary_gaia":"0"}', []],
      ['wds:00002+0002/BU    2/', 'pairs.unplaced', '{"primary":"A","secondary":"B"}', []],
    ]);
  });

  it('writes a second row beside the verdict where a witness heard said the opposite, naming every answer', () => {
    const overruled: Judgement = {
      decider: { witness: 'motion', answer: 'physical' }, heard: [{ witness: 'wds_flag', answer: 'optical' }, { witness: 'separation', answer: 'optical' }],
    };
    const rows = [...pairsLineageRows({ ...decisions, optical: { optical: new Map([[kept, overruled]]) } })].filter((r) => r.key.endsWith('/AB'));
    expect(rows.map((r) => r.code)).toEqual(['pairs.optical.motion-kept', 'pairs.disagree.motion-over-wds-flag']);
    expect(rows[1].params).toContain('"motion":"physical"');
    expect(rows[1].params).toContain('"separation":"optical"');
    expect(rows[1].params).toContain('"wds_flag":"optical"');
  });

  it('writes lines the stage writer accepts, every row an outcome', () => {
    expect([...pairsLineageRows(decisions)].every((r) => r.role === 'outcome')).toBe(true);
    expect(() => stageLineageText(PAIRS_CODES, sortLineageLines(pairsLineageLines(decisions)))).not.toThrow();
  });
});

describe('PAIRS_CODES', () => {
  it('declares one code per Stage 5 tag and per disagreement beside the duplicate, one-star, three blank and unplaced codes', () => {
    expect(PAIRS_CODES.live).toHaveLength(OPTICAL_VIA.length + DISAGREE_TAGS.length + 6);
  });

  it('folds one row per decision, a position-less pair counted under its tag and unplaced both', () => {
    const counts = foldStageLines(PAIRS_CODES, pairsLineageLines(decisions));
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(10);
    expect([counts['pairs.optical.magnitude-kept'], counts['pairs.unplaced']]).toEqual([1, 1]);
  });

  it('reaches the count snapshot with a newly declared code', () => {
    const { drift, refreshed } = seededCodeCheck(PAIRS_CODES, pairsLineageLines(decisions));
    expect(drift.drifted).toBe(true);
    expect(drift.report).toContain(`pairs.${SEEDED_BRANCH}`);
    expect(refreshed.drifted).toBe(false);
  });

  it('retires on every rejecting tier, and on nothing else', () => {
    const effects = codeEffects([PAIRS_CODES]);
    const retiring = PAIRS_CODES.live.filter((code) => effects.get(code) === 'retire');
    expect(retiring).toEqual(PAIRS_CODES.live.filter((code) => code.startsWith('pairs.rejected.')));
    expect(retiring).toHaveLength(OPTICAL_VIA.filter((via) => via.endsWith('_rejected')).length);
  });
});

describe('pairsIdentity', () => {
  const pairIn = (wdsId: string, discoverer: string, components: string) => decomposed(
    wdsPair({ wdsId, discoverer, components }), { primary: { gaiaSourceId: null }, secondary: { gaiaSourceId: null } },
  );
  const rejected = pairIn('00008+0008', 'STF   8', 'AB');
  const truncated = pairIn('00009+0009', 'STF   9', 'Aa1,2');
  type Row = PairDecisions['multiples']['rows'][number];
  const identityOf = (rows: readonly Row[], optical: ReadonlyMap<DecomposedPair, Judgement>, placed: readonly DecomposedPair[] = []) => (
    pairsIdentity({ wdsRowFates: { mergedEntries: [] }, optical: { optical }, multiples: { placed, droppedNoPosition: [], rows } }).map((r) => [r.key, r.designations])
  );

  it('names each side of a rejected pair no multiples.tsv row composes, keyed on the pair', () => {
    expect(identityOf([], new Map([[rejected, judged('gaia_pair_rejected')], [kept, judged('gaia_pair_kept')]]), [kept])).toEqual([
      ['wds:00008+0008/STF   8/AB', ['synth:00008+0008-A', 'synth:00008+0008-B']],
    ]);
  });

  it('leaves out a side a kept pair still ships, and a pair with no side left', () => {
    const a: Row = { systemId: '00008+0008-AC', comp: 'A', orbitRole: 'primary' };
    const b: Row = { systemId: '00008+0008-BD', comp: 'B', orbitRole: 'primary' };
    expect(identityOf([a], new Map([[rejected, judged('separation_rejected')]]))).toEqual([
      ['wds:00008+0008/STF   8/AB', ['synth:00008+0008-B']],
    ]);
    expect(identityOf([a, b], new Map([[rejected, judged('separation_rejected')]]))).toEqual([]);
  });

  it('names a merged entry\'s dropped letter alone, unless a row still composes it', () => {
    const wdsRowFates = { mergedEntries: [oneStar] };
    const identity = (rows: readonly Row[]) => pairsIdentity({ wdsRowFates, optical: { optical: new Map() }, multiples: { placed: [], droppedNoPosition: [], rows } });
    expect(identity([]).map((r) => [r.key, r.designations])).toEqual([['wds:00010+0010/DAM   1/AC', ['synth:00010+0010-C']]]);
    expect(identity([{ systemId: '00010+0010-_C', comp: 'C', orbitRole: 'standalone' }])).toEqual([]);
    expect(PAIRS_CODES.declarations['one-star'].effect).toBe('merge');
  });

  it('names each side of a pair no stage could place, unless a row composes it', () => {
    const noPosition = pairIn('00008+0008', 'STF  80', 'AC');
    const a: Row = { systemId: '00008+0008-_A', comp: 'A', orbitRole: 'standalone' };
    expect(identityOf([a], new Map([[noPosition, judged('magnitude_kept')]]))).toEqual([
      ['wds:00008+0008/STF  80/AC', ['synth:00008+0008-C']],
    ]);
  });

  it('parks a side both a rejected and an unplaced pair name, carrying it under each', () => {
    const noPosition = pairIn('00008+0008', 'STF  80', 'AC');
    expect(identityOf([], new Map([[rejected, judged('gaia_pair_rejected')], [noPosition, judged('magnitude_kept')]]))).toEqual([
      ['wds:00008+0008/STF   8/AB', ['synth:00008+0008-A', 'synth:00008+0008-B']],
      ['wds:00008+0008/STF  80/AC', ['synth:00008+0008-A', 'synth:00008+0008-C']],
    ]);
    expect([PAIRS_CODES.declarations.unplaced.effect, PAIRS_CODES.declarations['rejected.gaia-pair'].effect]).toEqual(['park', 'retire']);
  });

  it('keys a truncated secondary on its canonical letter, as promotion does', () => {
    expect(identityOf([], new Map([[truncated, judged('magnitude_rejected')]]))).toEqual([
      ['wds:00009+0009/STF   9/Aa1,2', ['synth:00009+0009-Aa1', 'synth:00009+0009-Aa2']],
    ]);
    const shipped: Row[] = [
      { systemId: '00009+0009-Aa1,2', comp: 'Aa1', orbitRole: 'primary' },
      { systemId: '00009+0009-Aa1,2', comp: '2', orbitRole: 'secondary' },
    ];
    expect(identityOf(shipped, new Map([[truncated, judged('magnitude_rejected')]]))).toEqual([]);
  });
});
