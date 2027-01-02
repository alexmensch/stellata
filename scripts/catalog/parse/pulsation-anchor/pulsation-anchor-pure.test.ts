import { describe, expect, it } from 'vitest';

import { J2000_JD } from '../../../../src/astro-core/astronomy-constants';
import { VAR_TYPE_CEPHEID, VAR_TYPE_ECLIPSING, VAR_TYPE_MIRA, VAR_TYPE_RR_LYRAE } from '../../../../src/catalog-format/record/catalog-pure';
import { enterPhase } from '../../record/record-phase';
import { makeStar } from '../star-fixture';
import { GAIA_VARI_CEPHEID, parseGaiaPulsators } from './gaia-pulsators-source';
import { anchorPulsations, phaseAtJ2000 } from './pulsation-anchor-pure';

const GCVS_JD = 2_455_479.905;
const GAIA_JD = 2_456_880.64806;

const variable = (over: Parameters<typeof makeStar>[0]) => makeStar({
  periodDays: 5.366208, amplitudeMag: 0.89, varType: VAR_TYPE_CEPHEID, gcvsEpochJd: GCVS_JD, ...over,
});

const anchor = (...stars: ReturnType<typeof makeStar>[]) => anchorPulsations(
  enterPhase('sorted', stars), [new Map([['1', { maximumJd: GAIA_JD }]]), new Map([['2', { maximumJd: GAIA_JD + 1 }]])],
);

describe('anchorPulsations', () => {
  it('takes Gaia\'s maximum from either table, else GCVS\'s epoch, else none', () => {
    const { records, counts } = anchor(
      variable({ gaiaSourceId: '1' }),
      variable({ gaiaSourceId: '2', varType: VAR_TYPE_RR_LYRAE }),
      variable({ gaiaSourceId: '3' }),
      variable({ gaiaSourceId: null, gcvsEpochJd: null }),
    );
    expect(records.map((r) => r.maximum)).toEqual([
      { jd: GAIA_JD, from: 'gaia' }, { jd: GAIA_JD + 1, from: 'gaia' }, { jd: GCVS_JD, from: 'gcvs' }, null,
    ]);
    expect(counts.pulsationAnchors).toEqual({ gaia: 2, gcvs: 1, none: 1 });
  });

  it('anchors and counts no other class, and no star without a period', () => {
    const { records, counts } = anchor(
      variable({ varType: VAR_TYPE_MIRA }),
      variable({ varType: VAR_TYPE_ECLIPSING }),
      variable({ gaiaSourceId: '1', periodDays: 0 }),
    );
    expect(records.map((r) => r.maximum)).toEqual([null, null, null]);
    expect(counts.pulsationAnchors).toEqual({ gaia: 0, gcvs: 0, none: 0 });
  });
});

describe('GCVS\'s miss at Gaia\'s maximum', () => {
  const YEAR = 365.25;
  /** A period that divides the gap, so the miss is exactly `cycles`. */
  const shared = (years: number, cycles: number) => variable({ gaiaSourceId: '1', periodDays: 5, gcvsEpochJd: GAIA_JD - years * YEAR + ((years * YEAR) % 5) - cycles * 5 });

  it('takes the median over every shared star, and the tail over the recent gaps', () => {
    const { counts } = anchor(shared(10, 0.05), shared(12, 0.15), shared(14, 0.3), shared(40, 0.4), variable({ gaiaSourceId: '3' }));
    expect(counts.cepheidGcvsMiss).toMatchObject({
      stars: 4, medianCycles: 0.225, recentStars: 3, recentMedianCycles: 0.15, recentOverTenth: 2, recentOverQuarter: 1,
    });
    expect(counts.rrLyraeGcvsMiss).toMatchObject({ stars: 0, medianCycles: NaN });
  });
});

describe('phaseAtJ2000', () => {
  it('is how far past the last maximum J2000 falls, whichever side the anchor is on', () => {
    expect(phaseAtJ2000(J2000_JD - 12.5, 10)).toBeCloseTo(0.25, 12);
    expect(phaseAtJ2000(J2000_JD + 12.5, 10)).toBeCloseTo(0.75, 12);
  });
});

describe('parseGaiaPulsators', () => {
  it('reads epoch_g from Gaia\'s zero and the fundamental period before the overtone, an empty cell as null', () => {
    const text = 'source_id\tpf\tp1_o\tepoch_g\tepoch_g_error\n'
      + '2200153454733285248\t5.36615354\t\t1683.14806\t0.00015\n7\t1.5\t1.1\t\t\n8\t\t0.3\t\t\n';
    expect([...parseGaiaPulsators(text, GAIA_VARI_CEPHEID)]).toEqual([
      ['2200153454733285248', { periodDays: 5.36615354, maximumJd: GAIA_JD }],
      ['7', { periodDays: 1.5, maximumJd: null }],
      ['8', { periodDays: 0.3, maximumJd: null }],
    ]);
  });
});
