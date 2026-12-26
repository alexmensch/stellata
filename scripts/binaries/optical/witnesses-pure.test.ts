import { describe, expect, it } from 'vitest';
import { calibrateGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { wdsPair } from '../../wds/wds-fixture';
import type { WdsPair } from '../../wds/wds-pure';
import { measured } from '../astrometry/astrometry-fixture';
import { UNRESOLVED_ASTROMETRY, type ComponentAstrometry, type MeasuredAstrometry } from '../astrometry/routes-pure';
import { evidence, gaiaRow, plx, sixtyOneCyg, type Case } from './evidence-fixture';
import { RADIAL_SEPARATION_SIGMA } from './separation-pure';
import { DISAGREE_TAGS, disagreementOf, judgePair, OPTICAL_REJECT_VIA, tagOf, WITNESSES } from './witnesses-pure';

const classify = (c: Case = {}) => tagOf(judgePair(evidence(c)).decider);
const fastMoving = (over: Partial<MeasuredAstrometry> = {}): MeasuredAstrometry => measured({ pmraMasyr: 4100, pmdecMasyr: -3200, ...over });

describe('judgePair: curated rejection', () => {
  it('rejects a listed pair before any other witness, a WDS physical flag and an orbit included', () => {
    expect(classify({ curatedRejection: true, notes: 'V   ', orbitVia: 'orb6' })).toBe('curated_rejected');
  });
});

describe('judgePair: long-baseline motion', () => {
  it('keeps a pair that moved together over a gap of 3σ to 10σ', () => {
    const SHARED = { parallaxErrorMas: 0.05, pmraMasyr: 4100, pmdecMasyr: -3200 };
    const split: Case = {
      primaryGaia: '1', secondaryGaia: '2', primaryAst: fastMoving(),
      rows: [gaiaRow('1', { ...SHARED, parallaxMas: 10.0 }), gaiaRow('2', { ...SHARED, parallaxMas: 9.7 })],
    };
    expect(classify({ ...split, pair: sixtyOneCyg() })).toBe('motion_kept');
    expect(classify({ ...split, pair: sixtyOneCyg({ dateFirst: 1985 }) })).toBe('separation_rejected');
  });
});

describe('judgePair: wide binary', () => {
  it('keeps a listed pair over a separation past the limit and a WDS optical flag', () => {
    const split: Case = {
      primaryGaia: '1', secondaryGaia: '2', wideBinaries: new Map([['1|2', 1e-8]]),
      rows: [gaiaRow('1', { parallaxMas: 10.0, parallaxErrorMas: 0.05 }), gaiaRow('2', { parallaxMas: 9.7, parallaxErrorMas: 0.05 })],
    };
    expect(classify({ ...split, wideBinaries: new Map() })).toBe('separation_rejected');
    expect(classify(split)).toBe('wide_binary_kept');
    expect(classify({ ...split, pair: wdsPair({ notes: 'U   ' }) })).toBe('wide_binary_kept');
  });
});

describe('judgePair: WDS notes', () => {
  it('keeps on T / V / Z, rejects on S / U / X / Y, and a reject char wins', () => {
    expect(classify({ notes: 'V   ' })).toBe('wds_flag_kept');
    expect(classify({ notes: 'U   ' })).toBe('wds_flag_rejected');
    expect(classify({ notes: 'VU  ' })).toBe('wds_flag_rejected');
  });
});

describe('judgePair: both Gaia', () => {
  const both = (p: Partial<GaiaAstrometryRow>, s: Partial<GaiaAstrometryRow>, rest: Case = {}) =>
    classify({ primaryGaia: '1', secondaryGaia: '2', rows: [gaiaRow('1', p), gaiaRow('2', s)], ...rest });

  it('keeps concordant parallax and proper motion', () => {
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.05, pmraMasyr: 10.0, pmdecMasyr: -5.0 },
      { parallaxMas: 10.01, parallaxErrorMas: 0.05, pmraMasyr: 10.1, pmdecMasyr: -4.9 })).toBe('gaia_pair_kept');
  });

  it('sends a within-limit 3σ parallax disagreement to the escape gate, which keeps a matching PM', () => {
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.001 }, { parallaxMas: 10.05, parallaxErrorMas: 0.001 })).toBe('gaia_pair_kept');
  });

  it('rejects a transverse velocity far past escape, keeps an orbital PM split inside it', () => {
    const at = (pmra: number) => both({ parallaxMas: 10.0, parallaxErrorMas: 0.05, pmraMasyr: 0, pmdecMasyr: 0 }, { parallaxMas: 10.0, parallaxErrorMas: 0.05, pmraMasyr: pmra, pmdecMasyr: 0 });
    expect(at(200.0)).toBe('gaia_pair_rejected');
    expect(at(10.0)).toBe('gaia_pair_kept');
  });

  it('raises the reject threshold by the orbital-PM budget (22039-2451 AC)', () => {
    const ac = (budget: number) => both({ parallaxMas: 10.0, parallaxErrorMas: 0.01, pmraMasyr: 0, pmdecMasyr: 0 },
      { parallaxMas: 10.0, parallaxErrorMas: 0.01, pmraMasyr: 30.0, pmdecMasyr: 0 }, { budget });
    expect(ac(0)).toBe('gaia_pair_rejected');
    expect(ac(5.0)).toBe('gaia_pair_kept');
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.01, pmraMasyr: 0, pmdecMasyr: 0 },
      { parallaxMas: 10.0, parallaxErrorMas: 0.01, pmraMasyr: 30.0, pmdecMasyr: 0 }, { fastBudget: 50.0 }), 'a fast sub-pair averages out')
      .toBe('gaia_pair_rejected');
  });

  it('withholds the budget from a pair not positively collocated (AR Cas AF / AG)', () => {
    expect(both({ parallaxMas: 4.9, parallaxErrorMas: 0.03, pmraMasyr: 0, pmdecMasyr: 0 },
      { parallaxMas: 4.9, parallaxErrorMas: 0.03, pmraMasyr: 3.6, pmdecMasyr: 0 }, { rhoLast: 67.0, totalMassMsun: 9.9, budget: 10.0 }))
      .toBe('gaia_pair_rejected');
  });

  it('keeps on a both-Gaia agreement whatever the fits\' flags, and never rejects on a flagged one', () => {
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.05, ruwe: 3.0 }, { parallaxMas: 10.01, parallaxErrorMas: 0.05 })).toBe('gaia_pair_kept');
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.5, ruwe: 3.0 }, { parallaxMas: 5.0, parallaxErrorMas: 0.001 }, { magPri: 4.0, magSec: 6.0 }))
      .toBe('magnitude_kept');
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.5 }, { parallaxMas: 5.0, parallaxErrorMas: 0.001 }, { magPri: 4.0, magSec: 6.0 }))
      .toBe('separation_rejected');
  });

  it('compares two Gaia rows on their common calibration footing: γ¹ For AB, A too bright for the zero-point B takes', () => {
    const gamma1For = { primaryGaia: '1', secondaryGaia: '2', rhoLast: 12.1, magPri: 6.14, magSec: 12.7 };
    const a = { parallaxMas: 8.9169, parallaxErrorMas: 0.0285, pmraMasyr: -51.2188, pmdecMasyr: -128.2369, ruwe: 1.1085, gMag: 5.859436, eclLatDeg: -38.73 };
    const b = { parallaxMas: 9.002, parallaxErrorMas: 0.017, pmraMasyr: -48.8819, pmdecMasyr: -128.6144, ruwe: 1.3567, gMag: 11.809315, eclLatDeg: -38.73 };
    expect(classify({ ...gamma1For, rows: [gaiaRow('1', a), gaiaRow('2', b)] })).toBe('gaia_pair_kept');
    const bAlone = calibrateGaiaRow(gaiaRow('2', b));
    expect(Math.abs(bAlone.parallaxMas! - a.parallaxMas) / Math.hypot(a.parallaxErrorMas, bAlone.parallaxErrorMas!)).toBeGreaterThan(RADIAL_SEPARATION_SIGMA);
  });

  it('lets an orbit on file override a both-Gaia disagreement', () => {
    expect(both({ parallaxMas: 10.0, parallaxErrorMas: 0.001 }, { parallaxMas: 10.05, parallaxErrorMas: 0.001 }, { orbitVia: 'orb6' })).toBe('fitting_orbit_kept');
  });
});

describe('judgePair: separation limit', () => {
  const pollux = gaiaRow('2', { parallaxMas: 3.36, parallaxErrorMas: 0.31 });

  it('rejects a well-measured companion far from the distance closer pairs lend its partner (Pollux F)', () => {
    expect(classify({ secondaryGaia: '2', rows: [pollux], rhoLast: 57.3, lentParallax: plx(96.5, 0.3) })).toBe('separation_rejected');
  });

  it('is silent for a concordant companion, with nothing lent, and below the poe floor', () => {
    const mags = { magPri: 4.0, magSec: 6.0 };
    expect(classify({ secondaryGaia: '2', rows: [gaiaRow('2', { parallaxMas: 100.5, parallaxErrorMas: 0.05 })], lentParallax: plx(100.0, 0.05), ...mags }))
      .toBe('magnitude_kept');
    expect(classify({ secondaryGaia: '2', rows: [pollux], ...mags })).toBe('magnitude_kept');
    expect(classify({ secondaryGaia: '2', rows: [gaiaRow('2', { parallaxMas: 3.36, parallaxErrorMas: 1.0 })], lentParallax: plx(100.0, 0.05), ...mags }))
      .toBe('magnitude_kept');
  });

  it('never lets a lent distance stand in for a side measured only by a distrusted fit', () => {
    const rows = [pollux, gaiaRow('1', { parallaxMas: 3.5, parallaxErrorMas: 0.3, ruwe: 2.5 })];
    expect(classify({ primaryGaia: '1', secondaryGaia: '2', rows, rhoLast: 57.3, lentParallax: plx(96.5, 0.3), magPri: 4.0, magSec: 6.0 }))
      .toBe('gaia_pair_kept');
  });

  it('yields to an orbit on file', () => {
    expect(classify({ secondaryGaia: '2', rows: [pollux], orbitVia: 'orb6', rhoLast: 57.3, lentParallax: plx(96.5, 0.3) })).toBe('fitting_orbit_kept');
  });
});

describe('judgePair: orbit and magnitude gap', () => {
  it('keeps a magnitude gap of 5 or less, rejects a wider one, keeps a pair with no magnitudes', () => {
    expect(classify({ magPri: 4.0, magSec: 6.0 })).toBe('magnitude_kept');
    expect(classify({ magPri: 2.0, magSec: 10.0 })).toBe('magnitude_rejected');
    expect(classify()).toBe('magnitude_kept');
  });

  it('lets an orbit on file override the gap (Sirius A-B) and the absence of data', () => {
    expect(classify({ magPri: -1.47, magSec: 8.44, orbitVia: 'orb6' })).toBe('fitting_orbit_kept');
    expect(classify({ orbitVia: 'gaia_nss' })).toBe('fitting_orbit_kept');
  });
});

describe('judgePair: an orbit filed under a pair', () => {
  const etaBoo: Case = { orbitVia: 'orb6_spectroscopic', orbitPeriodDays: 494.2, systemParallax: plx(88.0, 0.2), rhoLast: 114.3, notes: 'U   ' };

  it('is silent for a spectroscopic orbit too short for the pair\'s separation (η Boo AB)', () => {
    expect(classify(etaBoo)).toBe('wds_flag_rejected');
    expect(classify({ ...etaBoo, rhoLast: 0.1 })).toBe('fitting_orbit_kept');
    expect(classify({ ...etaBoo, systemParallax: null })).toBe('fitting_orbit_kept');
  });

  it('keeps on a visual orbit, fitted to the pair\'s own positions, whatever the distance says', () => {
    expect(classify({ ...etaBoo, orbitVia: 'orb6' })).toBe('fitting_orbit_kept');
  });
});

describe('judgePair: asymmetric Gaia + HIP2', () => {
  it('rejects a kpc split off a poorly measured Gaia parallax (Sirius A-C)', () => {
    expect(classify({ primaryHip: 32349, secondaryGaia: '2', rows: [gaiaRow('2', { parallaxMas: 0.5, parallaxErrorMas: 0.15 })], hip2: [[32349, 378.0]] }))
      .toBe('mixed_parallax_rejected');
  });

  it('keeps a concordant pair, whichever side is saturated', () => {
    const row = (id: string) => gaiaRow(id, { parallaxMas: 10.0, parallaxErrorMas: 0.1 });
    expect(classify({ primaryHip: 1, secondaryGaia: '2', rows: [row('2')], hip2: [[1, 10.01]] })).toBe('mixed_parallax_kept');
    expect(classify({ primaryGaia: '1', secondaryHip: 2, rows: [row('1')], hip2: [[2, 10.01]] })).toBe('mixed_parallax_kept');
  });

  it('never rejects on a distrusted Gaia fit: HIP2 stands in, an NSS refit stays trusted (ρ Her AB)', () => {
    const rhoHer = (ruwe: number, nss: readonly string[] = []) => classify({
      primaryGaia: '1', primaryHip: 85112, secondaryGaia: '2', rhoLast: 4.5, hip2: [[85112, 8.29, 0.33]], nss,
      rows: [gaiaRow('1', { parallaxMas: 9.949, parallaxErrorMas: 0.215, ruwe }), gaiaRow('2', { parallaxMas: 8.911, parallaxErrorMas: 0.078 })],
    });
    expect(rhoHer(1.0)).toBe('separation_rejected');
    expect(rhoHer(1.909)).toBe('mixed_parallax_kept');
    expect(rhoHer(1.909, ['1'])).toBe('separation_rejected');
  });

  it('keeps a 3σ HIP2-vs-Gaia offset worth under 1 pc (AU Mic)', () => {
    expect(classify({ primaryHip: 5, secondaryGaia: '2', rows: [gaiaRow('2', { parallaxMas: 103.1, parallaxErrorMas: 0.02 })], hip2: [[5, 94.3]] }))
      .toBe('mixed_parallax_kept');
  });
});

describe('judgePair: moved apart', () => {
  const pair = (over: Partial<WdsPair> = {}) => sixtyOneCyg({ rhoLast: 300.0, ...over });
  /** Under the long-baseline witness's twenty years. */
  const SHORT = 1985;
  const inherited = (via: 'unresolved' | 'athyg_position' | 'gaia_5p'): ComponentAstrometry =>
    via === 'unresolved' ? UNRESOLVED_ASTROMETRY : fastMoving({ astrometryVia: via, parallaxMas: null, parallaxErrorMas: null, pmraMasyr: null, pmdecMasyr: null });

  it('engages for a secondary with no parallax of its own', () => {
    expect(classify({ pair: pair(), primaryAst: fastMoving(), secondaryAst: inherited('unresolved') })).toBe('moved_apart_rejected');
    expect(classify({ pair: pair({ rhoLast: 5.0, dateFirst: SHORT }), primaryAst: fastMoving(), secondaryAst: inherited('unresolved') })).toBe('moved_apart_kept');
    expect(classify({ pair: pair(), primaryAst: fastMoving(), secondaryAst: inherited('athyg_position') })).toBe('moved_apart_rejected');
    expect(classify({ pair: pair({ rhoLast: 5.0, dateFirst: SHORT, magPri: 5.5, magSec: 11.0 }), primaryAst: fastMoving(), secondaryAst: inherited('gaia_5p') }), 'its primary\'s route, no identifier of its own (ι Crt B)')
      .toBe('moved_apart_kept');
  });

  it('is silent for a secondary with its own route, and with no primary PM', () => {
    expect(classify({ pair: pair(), primaryAst: fastMoving(), secondaryAst: inherited('gaia_5p'), secondaryGaia: '2' })).toBe('magnitude_kept');
    expect(classify({ pair: pair(), secondaryAst: inherited('unresolved') })).toBe('magnitude_kept');
  });

  it('lets a PM-less primary borrow the system PM anchor', () => {
    expect(classify({ pair: pair(), secondaryAst: inherited('unresolved'), systemPm: { pmraMasyr: 4100.0, pmdecMasyr: -3200.0 } }))
      .toBe('moved_apart_rejected');
  });
});

describe('OPTICAL_REJECT_VIA', () => {
  it('is every rejecting tag, in cascade order', () => {
    expect(OPTICAL_REJECT_VIA).toEqual([
      'curated_rejected', 'parallax_gap_rejected', 'motion_rejected', 'wds_flag_rejected', 'disturbed_gap_rejected', 'separation_rejected', 'gaia_pair_rejected', 'mixed_parallax_rejected', 'moved_apart_rejected', 'radial_velocity_rejected',
      'magnitude_rejected',
    ]);
  });
});

describe('the rank', () => {
  it('is orbit, decisive gap, listing, motion, flag, a disturbed gap, then the weaker tests', () => {
    expect(WITNESSES.map(({ name, voice }) => [name, voice])).toEqual([
      ['curated', 'quiet'],
      ['fitting_orbit', 'strong'], ['parallax_gap', 'strong'], ['wide_binary', 'strong'], ['motion', 'strong'], ['wds_flag', 'strong'],
      ['disturbed_gap', 'quiet'], ['separation', 'dissents'],
      ['gaia_pair', 'quiet'], ['mixed_parallax', 'quiet'], ['moved_apart', 'quiet'], ['radial_velocity', 'quiet'], ['magnitude', 'quiet'],
    ]);
  });

  const SHARED = { parallaxErrorMas: 0.05, pmraMasyr: 4100, pmdecMasyr: -3200 };
  const side = (id: string, parallaxMas: number) => gaiaRow(id, { ...SHARED, parallaxMas });
  const farApart = [side('1', 10.0), side('2', 5.0)];
  const apart = [side('1', 10.0), side('2', 9.7)];
  const moving: Case = { primaryGaia: '1', secondaryGaia: '2', primaryAst: fastMoving() };
  const listed = new Map([['1|2', 1e-8]]);
  const still = (notes: string) => sixtyOneCyg({ notes });

  it.each<[string, Case, string, string | null]>([
    ['an orbit over a decisive gap', { ...moving, rows: farApart, orbitVia: 'orb6' }, 'fitting_orbit_kept', 'fitting_orbit_over_parallax_gap'],
    ['a decisive gap over a listing', { ...moving, rows: farApart, wideBinaries: listed }, 'parallax_gap_rejected', 'parallax_gap_over_wide_binary'],
    ['a decisive gap over motion', { ...moving, rows: farApart, pair: still('    ') }, 'parallax_gap_rejected', 'parallax_gap_over_motion'],
    ['a listing over the flag', { ...moving, rows: apart, wideBinaries: listed, pair: still('U   ') }, 'wide_binary_kept', 'wide_binary_over_wds_flag'],
    ['the flag over a disturbed gap', { ...moving, rows: [{ ...side('1', 10.0), ruwe: 3 }, side('2', 5.0)], pair: wdsPair({ notes: 'V   ' }) }, 'wds_flag_kept', null],
    ['motion over the flag', { ...moving, rows: [side('1', 10.0), side('2', 10.0)], pair: still('U   ') }, 'motion_kept', 'motion_over_wds_flag'],
    ['the flag over a failed separation limit', { ...moving, rows: apart, notes: 'T   ' }, 'wds_flag_kept', 'wds_flag_over_separation'],
  ])('puts %s, and says so', (_, c, tag, disagreement) => {
    const judgement = judgePair(evidence(c));
    expect([tagOf(judgement.decider), disagreementOf(judgement)]).toEqual([tag, disagreement]);
  });

  it('names the highest-ranked witness overruled, and hears the rest', () => {
    const judgement = judgePair(evidence({ ...moving, rows: apart, orbitVia: 'orb6', wideBinaries: listed, pair: still('U   ') }));
    expect(disagreementOf(judgement)).toBe('fitting_orbit_over_wds_flag');
    expect(judgement.heard.map(({ witness, answer }) => `${witness} ${answer}`)).toEqual([
      'wide_binary physical', 'motion physical', 'wds_flag optical', 'separation optical',
    ]);
  });

  it('codes nothing where the strong witnesses agree, for a curated rejection, and under a weak decider', () => {
    expect(disagreementOf(judgePair(evidence({ orbitVia: 'orb6', notes: 'T   ' })))).toBeNull();
    expect(judgePair(evidence({ curatedRejection: true, orbitVia: 'orb6' })).heard).toEqual([]);
    expect(judgePair(evidence({ ...moving, rows: apart })).heard).toEqual([]);
  });

  it('allows a disagreement only between witnesses that can answer oppositely', () => {
    expect(DISAGREE_TAGS).toHaveLength(13);
    expect(DISAGREE_TAGS).not.toContain('fitting_orbit_over_wide_binary');
    expect(DISAGREE_TAGS).not.toContain('parallax_gap_over_separation');
  });
});
