import { describe, it, expect } from 'vitest';

import {
  isLowPrecisionParallax,
  resolveParallax,
  PARALLAX_SN_FLOOR,
  PARALLAX_LOW_PRECISION_SN,
  type ParallaxResolution,
  type ParallaxSources,
} from './parallax-cascade';
import { DIST_VIA_VALUES, SOL_ABSOLUTE_V_MAGNITUDE } from '../../../../src/catalog-format/record/catalog-pure';
import { calibratedGaiaRow } from '../../sources/gaia-astrometry-fixture';
import type { CitedParallax } from '../../cited-parallax';
import type { SiblingParallax } from './pair-member-parallax';
import type { GlieseRow } from '../../gliese-parse-pure';
import { glieseRow } from '../../gliese-fixture';
import { CNS5 } from '../../classic-ids/cns5-source';
import { SIMBAD_VALUES } from '../../simbad/simbad-values-source';
import { HIP2 } from '../../sources/hip2-source';
import { sourceRowRef, type AnySourceRowRef } from '../../../util/sources/row-ref-pure';

const GAIA_DR2 = '2018yCat.1345....0G';
const GAIA_DR2_PAPER = '2018A&A...616A...1G';
const VAN_LEEUWEN = '2007A&A...474..653V';
const LITERATURE = '2014ApJ...784..156D';

const HIP2_REF = sourceRowRef(HIP2, 1);
const CNS5_REF = sourceRowRef(CNS5, 1);
const SIMBAD_REF = sourceRowRef(SIMBAD_VALUES, 1);

const NONE: ParallaxSources = {
  gaia: null, hip2: null, cns5: null, gliese: null, simbad: null, pairMember: null, curated: null,
};

const hip2 = (plxMas: number, plxErrorMas: number | null) => ({
  raDeg: 0, decDeg: 0, plxMas, plxErrorMas, pmRaMasyr: null, pmDeMasyr: null, pmRaErrorMasyr: null, pmDeErrorMasyr: null, ref: HIP2_REF,
});
const gliese = (plxMas: number | null, trigonometric = true): GlieseRow => glieseRow('423', {
  name: 'Gl 423', comp: 'A',
  parallax: plxMas === null ? null : { mas: plxMas, errMas: 1.0, trigonometric },
});
// One builder for both bibcoded tiers — CNS5 and SIMBAD carry the same
// CitedParallax shape.
const sibling = (mas: number): SiblingParallax => ({
  sourceId: '3216486478101982592', mas, errMas: 0.0622, ref: calibratedGaiaRow().ref,
});
const cited = (
  mas: number, bibcode: string, errMas: number | null = 0.1, ref: AnySourceRowRef = CNS5_REF,
): CitedParallax => ({ mas, errMas, bibcode, ref });
const simbad = (mas: number, bibcode: string): CitedParallax => cited(mas, bibcode, undefined, SIMBAD_REF);

const plxMas = (res: ParallaxResolution): number | undefined =>
  res.via === 'none' || res.via === 'curated' ? undefined : res.value.mas;
const refusedMas = (res: ParallaxResolution): number[] => res.refusals.map((r) => r.mas);
const lowPrecision = (res: ParallaxResolution): boolean =>
  res.via !== 'none' && res.via !== 'curated' && isLowPrecisionParallax(res.value);

describe('parallax-cascade / tier order', () => {
  it('takes the record\'s own Gaia 5p parallax where its error is the smallest', () => {
    const res = resolveParallax({
      ...NONE,
      gaia: calibratedGaiaRow({ parallaxMas: 40, parallaxErrorMas: 0.1 }),
      hip2: hip2(10, 0.1),
      cns5: cited(20, LITERATURE, null),
      gliese: gliese(30),
      simbad: simbad(50, LITERATURE),
    });
    expect(res.via).toBe('gaia_dr3_inversion');
    expect(plxMas(res)).toBe(40);
  });

  it('mirrors the direction cascade: HIP2 only where Gaia states no parallax, '
    + 'never over a converged fit', () => {
    const twoP = calibratedGaiaRow({ parallaxMas: null, parallaxErrorMas: null });
    expect(resolveParallax({ ...NONE, gaia: twoP, hip2: hip2(10, 0.5) }).via)
      .toBe('hip2_parallax');
  });

  // delta And (HIP 3092): its companion's clean fit reads 30.95 +/- 0.04 mas.
  it('takes HIP2 where its error is smaller than Gaia\'s, naming the parallax passed over', () => {
    const gaia = calibratedGaiaRow({ parallaxMas: 31.5735, parallaxErrorMas: 0.4546 });
    const res = resolveParallax({ ...NONE, gaia, hip2: hip2(30.91, 0.15) });
    expect(res.via).toBe('hip2_parallax');
    expect(plxMas(res)).toBe(30.91);
    expect(res.refusals).toEqual([{ tier: 'gaia_dr3_inversion', reason: 'larger_error', mas: 31.5735, ref: gaia.ref }]);
  });

  // HIP 57146: Gaia 17.41 +/- 0.02 against HIP2's 187.2 +/- 37.48.
  it('keeps Gaia over a coarser HIP2 value, and names nothing passed over', () => {
    const res = resolveParallax({
      ...NONE, gaia: calibratedGaiaRow({ parallaxMas: 17.4129, parallaxErrorMas: 0.0187 }), hip2: hip2(187.2, 37.48),
    });
    expect(res.via).toBe('gaia_dr3_inversion');
    expect(res.refusals).toEqual([]);
  });

  // alpha Cen B: V/70A 749 +/- 4.7, HIP2 796.92 +/- 25.9.
  it('takes V/70A\'s trigonometric parallax where its error is the smallest', () => {
    const res = resolveParallax({
      ...NONE, hip2: hip2(796.92, 25.9),
      gliese: glieseRow('559B', { name: 'Gl 559', comp: 'B', parallax: { mas: 749, errMas: 4.7, trigonometric: true } }),
    });
    expect(res.via).toBe('gliese_plx');
    expect(refusedMas(res)).toEqual([796.92]);
  });

  it('never lets V/70A\'s estimate or a parallax with no stated error win on error', () => {
    const gaia = calibratedGaiaRow({ parallaxMas: 40, parallaxErrorMas: 5 });
    expect(resolveParallax({ ...NONE, gaia, gliese: gliese(30, false) }).via).toBe('gaia_dr3_inversion');
    expect(resolveParallax({ ...NONE, gaia, hip2: hip2(30, null) }).via).toBe('gaia_dr3_inversion');
  });

  it('keeps Gaia on equal errors', () => {
    const gaia = calibratedGaiaRow({ parallaxMas: 40, parallaxErrorMas: 0.5 });
    expect(resolveParallax({ ...NONE, gaia, hip2: hip2(30, 0.5) }).via).toBe('gaia_dr3_inversion');
  });

  it('falls HIP2 → CNS5 → Gliese → SIMBAD → bound sibling where each measures alone', () => {
    const order: Array<[Partial<ParallaxSources>, string]> = [
      [{ hip2: hip2(10, 0.5) }, 'hip2_parallax'],
      [{ cns5: cited(20, LITERATURE, null) }, 'cns5_plx'],
      [{ gliese: gliese(30) }, 'gliese_plx'],
      [{ simbad: simbad(50, LITERATURE) }, 'simbad_plx'],
      [{ pairMember: sibling(2.47) }, 'pair_member_parallax'],
    ];
    for (const [src, via] of order) {
      expect(resolveParallax({ ...NONE, ...src }).via).toBe(via);
    }
  });

  it('answers a curated placement only once every measured tier has missed', () => {
    const origin = { absoluteVMagnitude: SOL_ABSOLUTE_V_MAGNITUDE };
    expect(resolveParallax({ ...NONE, curated: origin })).toEqual({
      via: 'curated', value: origin, evidence: [], refusals: [],
    });
    expect(resolveParallax({ ...NONE, hip2: hip2(10, 0.5), curated: origin }).via).toBe('hip2_parallax');
  });

  it('ignores a non-positive parallax rather than inverting it', () => {
    expect(resolveParallax({ ...NONE, hip2: hip2(-1.2, 0.5) }).via).toBe('none');
    expect(resolveParallax({ ...NONE, hip2: hip2(0, 0.5) }).via).toBe('none');
  });
});

describe('parallax-cascade / the precision floor', () => {
  it('refuses a parallax indistinguishable from zero — its inverse is '
    + 'unbounded, not merely imprecise', () => {
    // HIP 77442: 0.04 ± 0.36 mas, S/N 0.11. Inverted it reads 25,000 pc for a
    // V 5.89 naked-eye star, which is the catastrophe the floor exists for.
    const res = resolveParallax({ ...NONE, hip2: hip2(0.04, 0.36) });
    expect(res.via).toBe('none');
    expect(refusedMas(res)).toEqual([0.04]);
  });

  it('admits a parallax fractionally above the floor — HIP 37 at S/N 1.03 '
    + 'ships flagged rather than dropping, and the boundary is exclusive', () => {
    const res = resolveParallax({ ...NONE, hip2: hip2(2.62, 2.55) });
    expect(res.via).toBe('hip2_parallax');
    expect(lowPrecision(res)).toBe(true);
  });

  it('admits a parallax above the floor but below the 20% bound, and flags it', () => {
    const res = resolveParallax({ ...NONE, hip2: hip2(10, 4) });
    expect(res.via).toBe('hip2_parallax');
    expect(lowPrecision(res)).toBe(true);
  });

  it('does not flag a parallax at or above the 20% bound', () => {
    expect(lowPrecision(resolveParallax({ ...NONE, hip2: hip2(10, 2) })))
      .toBe(false);
  });

  it('admits a parallax whose error is unpublished — an absent error bar is '
    + 'not evidence the value is bad', () => {
    const res = resolveParallax({ ...NONE, hip2: hip2(10, null) });
    expect(res.via).toBe('hip2_parallax');
    expect(lowPrecision(res)).toBe(false);
  });

  it('the floor sits below the low-precision bound, so the flagged band is '
    + 'non-empty by construction', () => {
    expect(PARALLAX_SN_FLOOR).toBeLessThan(PARALLAX_LOW_PRECISION_SN);
    expect(PARALLAX_SN_FLOOR).toBe(1.0);
    expect(PARALLAX_LOW_PRECISION_SN).toBe(5.0);
  });

  // The floor gates every tier BELOW Gaia, not HIP2 alone. Before it did, 8
  // sub-floor SIMBAD parallaxes reached records and inverted to 54,000-714,000
  // pc, leaving the walk through MAX_DIST_PC — the one exit that is not a
  // record-parity park (/docs/catalog-driver.md#61-record-parity) — so those rows neither shipped nor parked.
  it('refuses a sub-floor parallax on every tier below Gaia, and parks each '
    + 'as a refusal rather than as nothing published', () => {
    const subFloor: Array<[Partial<ParallaxSources>, string, number]> = [
      [{ cns5: cited(0.05, LITERATURE, 0.5) }, 'cns5', 0.05],
      [{ gliese: gliese(0.5) }, 'gliese trigonometric', 0.5],
      [{ simbad: cited(0.05, LITERATURE, 0.5) }, 'simbad', 0.05],
      [{ gliese: gliese(0.5, false) }, 'gliese photometric', 0.5],
    ];
    for (const [src, tier, mas] of subFloor) {
      const res = resolveParallax({ ...NONE, ...src });
      expect(res.via, tier).toBe('none');
      expect(res.via === 'none', tier).toBe(true);
      // A non-empty list is what picks refused_no_defensible_parallax over
      // no_parallax_published on the record-parity ledger (/docs/catalog-driver.md#61-record-parity) the parity gate subtracts,
      // and the values are what companion promotion matches a pair row against.
      expect(refusedMas(res), tier).toEqual([mas]);
    }
  });

  it('leaves the Gaia tier ungated, because Bailer-Jones sits above it for '
    + 'exactly the low-S/N case', () => {
    const res = resolveParallax({
      ...NONE,
      gaia: calibratedGaiaRow({ parallaxMas: 0.04, parallaxErrorMas: 0.36 }),
    });
    expect(res.via).toBe('gaia_dr3_inversion');
    expect(refusedMas(res)).toEqual([]);
  });

  it('falls THROUGH a sub-floor tier to the next one that clears the floor', () => {
    const res = resolveParallax({
      ...NONE,
      cns5: cited(0.05, LITERATURE, 0.5),
      gliese: gliese(30),
    });
    expect(res.via).toBe('gliese_plx');
    expect(plxMas(res)).toBe(30);
    expect(res.refusals).toEqual([{ tier: 'cns5_plx', reason: 'below_sn_floor', mas: 0.05, ref: CNS5_REF }]);
  });

  it('admits a sub-floor-looking Gliese parallax whose error is unpublished, '
    + 'on the same benefit-of-the-doubt rule HIP2 gets', () => {
    const noError = glieseRow('423', {
      name: 'Gl 423', comp: 'A',
      parallax: { mas: 0.5, errMas: null, trigonometric: true },
    });
    const res = resolveParallax({ ...NONE, gliese: noError });
    expect(res.via).toBe('gliese_plx');
    expect(refusedMas(res)).toEqual([]);
  });
});

describe('parallax-cascade / the Gaia-bibcode skip rule', () => {
  it('refuses a CNS5 or SIMBAD parallax citing a Gaia release on a 2p row', () => {
    const twoP = calibratedGaiaRow({ parallaxMas: null, parallaxErrorMas: null });
    const res = resolveParallax({
      ...NONE,
      gaia: twoP,
      cns5: cited(114.49, GAIA_DR2, null),
      simbad: simbad(114.5, GAIA_DR2),
    });
    expect(res.via).toBe('none');
    expect(refusedMas(res)).toEqual([114.49, 114.5]);
  });

  it('catches the release paper as well as the VizieR table — CNS5 cites one '
    + 'form and SIMBAD the other', () => {
    const res = resolveParallax({
      ...NONE,
      gaia: calibratedGaiaRow({ parallaxMas: null, parallaxErrorMas: null }),
      cns5: cited(114.49, GAIA_DR2_PAPER, null),
    });
    expect(res.via).toBe('none');
    expect(res.refusals).toEqual([{ tier: 'cns5_plx', reason: 'gaia_release', mas: 114.49, ref: CNS5_REF }]);
  });

  it('keeps a Gaia citation where no Gaia solution stands behind the row — '
    + 'the rule gates on the 2p fit, not on the tier', () => {
    const res = resolveParallax({
      ...NONE,
      cns5: cited(114.49, GAIA_DR2, null),
    });
    expect(res.via).toBe('cns5_plx');
  });

  it('falls THROUGH a refused tier to Gliese, which no Gaia release stands '
    + 'behind', () => {
    const res = resolveParallax({
      ...NONE,
      gaia: calibratedGaiaRow({ parallaxMas: null, parallaxErrorMas: null }),
      cns5: cited(114.49, GAIA_DR2, null),
      gliese: gliese(115.0),
    });
    expect(res.via).toBe('gliese_plx');
    expect(plxMas(res)).toBe(115.0);
  });

  it('does not refuse a DR1/TGAS citation — a joint Gaia+Tycho solution is a '
    + 'different measurement, not the same fit returning', () => {
    const res = resolveParallax({
      ...NONE,
      gaia: calibratedGaiaRow({ parallaxMas: null, parallaxErrorMas: null }),
      simbad: simbad(7.2, '2016A&A...595A...2G'),
    });
    expect(res.via).toBe('simbad_plx');
  });
});

// V/70A prints a resulting parallax that is trigonometric on about half its
// rows and a photometric or spectroscopic estimate on the rest. The two are
// separate tiers on either side of SIMBAD: a colour-magnitude estimate is not a
// measurement, and inverting one to derive the record's own absolute magnitude
// assumes the answer, so any bibcoded parallax of the star outranks it.
describe('parallax-cascade / V/70A\'s two tiers straddle SIMBAD', () => {
  const SIMBAD_EDR3 = '2020yCat.1350....0G';

  it('takes a trigonometric V/70A parallax ABOVE a bibcoded SIMBAD one', () => {
    const res = resolveParallax({
      ...NONE,
      gliese: gliese(115.0, true),
      simbad: simbad(29.9357, SIMBAD_EDR3),
    });
    expect(res.via).toBe('gliese_plx');
    expect(plxMas(res)).toBe(115.0);
  });

  // Gl 92.1 / HD 14039: V/70A prints 41.0 +/- 6.0 under n_plx='r', which
  // inverted to 24.390 pc. The record carries no Gaia source_id, so there is no
  // 2p fit to distrust and SIMBAD's EDR3-cited 29.9357 is admissible — 33.405
  // pc, ~27% further out and the value a measurement actually supports.
  it('takes SIMBAD ABOVE a photometric V/70A parallax — Gl 92.1', () => {
    const res = resolveParallax({
      ...NONE,
      gliese: gliese(41.0, false),
      simbad: simbad(29.9357, SIMBAD_EDR3),
    });
    expect(res.via).toBe('simbad_plx');
    expect(1000 / (plxMas(res) as number)).toBeCloseTo(33.405, 3);
  });

  // xi UMa (Gl 423 A/B, V 4.33/4.80): Gaia fitted position only, HIP 55203 is
  // absent from HIP2, and both CNS5's and SIMBAD's parallaxes are withdrawn DR2
  // fits the skip rule refuses. The photometric estimate is the only thing left,
  // and the alternative to taking it is no record at all.
  it('reaches the photometric tier where every measurement is refused, rather '
    + 'than parking the row', () => {
    const res = resolveParallax({
      ...NONE,
      gaia: calibratedGaiaRow({ parallaxMas: null, parallaxErrorMas: null }),
      cns5: cited(114.49, GAIA_DR2, null),
      simbad: simbad(114.4867, GAIA_DR2),
      gliese: gliese(96.0, false),
    });
    expect(res.via).toBe('gliese_photometric_plx');
    expect(plxMas(res)).toBe(96.0);
  });

  it('parks a row whose only V/70A parallax is photometric and absent', () => {
    const res = resolveParallax({ ...NONE, gliese: gliese(null, false) });
    expect(res.via).toBe('none');
  });

  // The bottom tier, because it is the only one that is not a parallax
  // measurement of anything. A bound sibling's clean fit at least measures a
  // star at this distance, so it outranks a colour estimate of this one.
  it('ranks below a bound sibling\'s measured fit', () => {
    const res = resolveParallax({
      ...NONE,
      gliese: gliese(96.0, false),
      pairMember: sibling(2.4744),
    });
    expect(res.via).toBe('pair_member_parallax');
  });
});

describe('parallax-cascade / the van Leeuwen laundering rule', () => {
  it('refuses a SIMBAD parallax citing van Leeuwen once the floor has already '
    + 'refused that same HIP2 value', () => {
    const res = resolveParallax({
      ...NONE,
      hip2: hip2(0.04, 0.36),
      simbad: simbad(0.04, VAN_LEEUWEN),
    });
    expect(res.via).toBe('none');
    expect(res.refusals).toEqual([
      { tier: 'hip2_parallax', reason: 'below_sn_floor', mas: 0.04, ref: HIP2_REF },
      { tier: 'simbad_plx', reason: 'hipparcos2', mas: 0.04, ref: SIMBAD_REF },
    ]);
  });

  it('keeps a van Leeuwen citation where the floor never fired — the rule is '
    + 'about re-serving a refusal, not about the publication', () => {
    const res = resolveParallax({ ...NONE, simbad: simbad(7.61, VAN_LEEUWEN) });
    expect(res.via).toBe('simbad_plx');
  });

  it('still admits an INDEPENDENT SIMBAD value after the floor refuses HIP2', () => {
    const res = resolveParallax({
      ...NONE,
      hip2: hip2(0.04, 0.36),
      simbad: simbad(24.7, LITERATURE),
    });
    expect(res.via).toBe('simbad_plx');
    expect(plxMas(res)).toBe(24.7);
  });
});

describe('parallax-cascade / the bound-sibling tier', () => {
  it('places a record no owned tier reached on its sibling\'s clean fit — this '
    + 'is what keeps sigma Orionis', () => {
    const res = resolveParallax(
      { ...NONE, gaia: calibratedGaiaRow({ parallaxMas: null }), pairMember: sibling(2.5054269309370705) });
    expect(res.via).toBe('pair_member_parallax');
    expect(1000 / (plxMas(res) as number)).toBe(399.1335718683217);
    expect(refusedMas(res)).toEqual([]);
  });

  it('lends a neighbour\'s measurement only after every tier stating the '
    + 'record\'s OWN has been asked', () => {
    const res = resolveParallax(
      { ...NONE, simbad: simbad(50, LITERATURE), pairMember: sibling(2.47) });
    expect(res.via).toBe('simbad_plx');
  });

  it('rescues a row a skip rule refused, and still names the refused tier — '
    + 'its lineage must say what it passed over', () => {
    const res = resolveParallax({
      ...NONE,
      gaia: calibratedGaiaRow({ parallaxMas: null }),
      simbad: simbad(3.04, GAIA_DR2),
      pairMember: sibling(2.4744),
    });
    expect(res.via).toBe('pair_member_parallax');
    expect(res.refusals).toEqual([{ tier: 'simbad_plx', reason: 'gaia_release', mas: 3.04, ref: SIMBAD_REF }]);
  });
});

describe('parallax-cascade / the residual', () => {
  it('separates a row nothing measured from one whose value was refused', () => {
    expect(resolveParallax(NONE)).toMatchObject({
      via: 'none', refusals: [],
    });
    expect(resolveParallax({ ...NONE, hip2: hip2(1, 5) })).toMatchObject({
      via: 'none',
      refusals: [{ tier: 'hip2_parallax', reason: 'below_sn_floor', mas: 1 }],
    });
  });

  it('never returns an override layer — those replace a resolved distance and '
    + 'are not parallax tiers', () => {
    const vias = new Set(DIST_VIA_VALUES);
    expect(vias.has('bailer_jones')).toBe(true);
    expect(vias.has('lmc_kinematic')).toBe(true);
    for (const src of [NONE, { ...NONE, hip2: hip2(10, 0.1) }]) {
      const via = resolveParallax(src).via;
      expect(via).not.toBe('bailer_jones');
      expect(via).not.toBe('lmc_kinematic');
    }
  });
});
