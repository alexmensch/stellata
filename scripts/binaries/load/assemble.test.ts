import { describe, expect, it } from 'vitest';

import { componentKey, discovererKey, pairRowKey } from '../component-tokens-pure';
import { blankPair, orb6Entry, wdsPair } from '../../wds/wds-fixture';
import { companionEntry, type CuratedCoincidence } from './coincident/coincident-companions-pure';
import { gaia5pRow, mscOrbit, mscSystem } from './load-fixture';
import { assembleReferenceCatalogs, stage1Counts, type Stage1Inputs } from './reference-catalogs';
import type { SimbadWdsXid } from './simbad-pure';
import { stage1Report } from './stage1-report-pure';
import { calibrateGaiaRows } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import { printedHipTable } from '../../catalog/photometry/photometry-fixture';

function inputs(over: Partial<Stage1Inputs> = {}): Stage1Inputs {
  return {
    wdsSumm: [
      wdsPair({ wdsId: '10000+0000', components: 'AB' }),
      wdsPair({ wdsId: '10000+0000', components: 'AB', nObs: 4 }),
      blankPair('20000+0000'),
      blankPair('30000+0000', 'TST   2'),
    ],
    orb6: {
      entries: [
        orb6Entry({ wdsId: '20000+0000', components: '' }),
        orb6Entry({ wdsId: '30000+0000', discoverer: 'TST   2', components: 'YY' }),
      ],
      grades: ['graded', 'graded'],
    },
    orb6ComponentOverrides: new Map([[discovererKey('30000+0000', 'TST   2'), 'Aa,Ab']]),
    ccdm: { hipToCcdm: new Map(), ccdmToHips: new Map(), rows: 0 },
    hip2: new Map(),
    hipToGaia: new Map([[1, '11'], [2, '99']]),
    hipMatchArcsec: new Map(),
    hipReferenceComponent: new Map(),
    hipVMag: printedHipTable([[1, 1], [2, 1]]),
    tycToGaia: new Map(),
    nss: new Map(),
    astrometry: calibrateGaiaRows([
      ['11', gaia5pRow({ sourceId: '11', gMag: 9 })],
      ['99', gaia5pRow({ sourceId: '99', gMag: 9 })],
    ]),
    astrometryExclusions: new Map([['99', 'blend']]),
    opticalPairRejections: new Map(),
    coincidentCompanions: [],
    simbadWdsXids: new Map(),
    simbadSptypeByOid: new Map(),
    componentSptypeOverrides: new Map(),
    manifest: { kind: 'withheld' },
    msc: { systems: [mscSystem(), mscSystem({ prim: 'Aa', sec: 'Ab', parent: 'A' })], orbits: [mscOrbit()], components: [] },
    ...over,
  };
}

describe('assembleReferenceCatalogs', () => {
  const c = assembleReferenceCatalogs(inputs());

  it('runs the passes in order: dedup, curated letters, orphans, rescue, MSC inner pairs', () => {
    expect(c.pairs.map((p) => `${p.wdsId} ${p.discoverer} ${p.components}`)).toEqual([
      '10000+0000 TST   1 AB',
      '20000+0000 TST   1 AB',
      '30000+0000 TST   2 ',
      '30000+0000 TST   2 Aa,Ab',
      '10000+0000 MSC Aa,Ab',
    ]);
    expect(c.orb6.map((e) => e.components)).toEqual(['AB', 'Aa,Ab']);
    expect(c.blankRescue.map((d) => d.outcome)).toEqual(['rescued', 'donor']);
    expect(c.wdsDedup.map((d) => d.outcome)).toEqual(['dropped', 'kept', 'kept', 'kept']);
    expect(c.orb6Overrides).toEqual(['unchanged', 'applied']);
  });

  describe('with two entries curated as one star', () => {
    const W = '40000+0000';
    const pair = (components: string, magSec: number) => wdsPair({ wdsId: W, components, magSec });
    const xid: SimbadWdsXid = { wdsId: W, component: 'C', simbadOid: 7, simbadMainId: 'X', gaiaSourceId: '5', hip: null };
    const verdict: CuratedCoincidence = { wdsId: W, first: companionEntry('AB')!, second: companionEntry('AC')!, verdict: 'one-star', magnitudesFrom: 'second', reason: 'why' };
    const over: Partial<Stage1Inputs> = {
      wdsSumm: [pair('AB', 10), pair('AC', 12)], coincidentCompanions: [verdict],
      simbadWdsXids: new Map([[componentKey(W, 'C'), xid]]), simbadSptypeByOid: new Map([[7, 'M2']]),
    };

    it('ships the merged pair alone, SIMBAD\'s object and type under the letter it keeps', () => {
      const merged = assembleReferenceCatalogs(inputs(over));
      expect(merged.pairs.filter((p) => p.wdsId === W).map((p) => [p.components, p.magSec])).toEqual([['AB', 12]]);
      expect([...merged.simbadWdsXids]).toEqual([[componentKey(W, 'B'), { ...xid, component: 'B' }]]);
      expect([...merged.indices.simbadWdsSpectra]).toEqual([[componentKey(W, 'B'), 'M2']]);
    });

    it.each([
      ['an ORB6 orbit', { orb6: { entries: [orb6Entry({ wdsId: W, components: 'AC' })], grades: ['graded'] } }],
      ['an MSC pair', { msc: { systems: [mscSystem({ wdsId: W, sec: 'C' })], orbits: [], components: [] } }],
      ['an MSC orbit', { msc: { systems: [], orbits: [mscOrbit({ wdsId: W, syst: 'A,C' })], components: [] } }],
      ['an MSC component', { msc: { systems: [], orbits: [], components: [{ wdsId: W, comp: 'C', spt: '', vmag: null }] } }],
      ['a curated spectral type', { componentSptypeOverrides: new Map([[componentKey(W, 'C'), 'M2']]) }],
      ['a curated optical rejection', { opticalPairRejections: new Map([[pairRowKey(W, 'AC'), 'why']]) }],
    ] satisfies readonly (readonly [string, Partial<Stage1Inputs>])[])('refuses to lose %s filed under the dropped letter', (_, filed) => {
      expect(() => assembleReferenceCatalogs(inputs({ ...over, ...filed }))).toThrow('C is also named by');
    });
  });

  it('drops excluded astrometry before the magnitude gate weighs the HIP cross-walk', () => {
    expect(c.astrometryExclusion).toEqual(['kept', 'excluded']);
    expect([...c.indices.hipToGaia]).toEqual([[2, '99']]);
    expect(c.indices.xwalkMagRejected).toEqual([{ hip: 1, sourceId: '11' }]);
  });

  it('counts its snapshot keys from the outcomes', () => {
    expect(stage1Counts(c)).toEqual({
      msc_orbits_unmapped: 0,
      xwalk_hip_mag_rejected: 1,
      synthesized_orb6_orphan_pairs: 1,
      synthesized_msc_inner_pairs: 1,
      blank_components_rescued: 1,
      motionless_sources_hip2: 0, motionless_sources_tycho2: 0, motionless_sources_cns5: 0, motionless_sources_gliese: 0,
      motionless_sources_simbad: 0, motionless_sources_held: 0,
    });
  });

  it('fails the row bands a truncated input misses', () => {
    expect(c.checks.map((check) => check.kind)).toEqual(['fail', 'fail', 'fail', 'fail', 'fail']);
  });

  it('reports what the magnitude gate rejected', () => {
    expect(stage1Report(c)).toContain('rejected 1 magnitude-inconsistent HIP cross-walk bindings (G - V > 1)');
  });
});
