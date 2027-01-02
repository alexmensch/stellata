import { describe, expect, it } from 'vitest';
import { SPECTRAL_UNKNOWN } from '../../../../src/catalog-format/spectral/spectral-classify';
import { makeStar } from '../../parse/star-fixture';
import { middleOf, type VRange } from '../../parse/gcvs/gcvs-parse';
import type { Star } from '../../parse/stars-parse';
import { FLAG_NO_LIGHT } from '../../../../src/catalog-format/record/catalog-pure';
import {
  anchorMagIsCatalogued, componentDepth, dimAnchors, GAIA_BLEND_MAX_SEP_ARCSEC, type AnchorDimCandidate,
} from './anchor-dim';

const BLEND_MAG = 5 - 2.5 * Math.log10(1 + Math.pow(10, -0.4));

function candidate(member: Star, overrides: Partial<AnchorDimCandidate> = {}): AnchorDimCandidate {
  return {
    anchorIdx: 0, member, memberSpectral: SPECTRAL_UNKNOWN, source: 'own', dmag: 1, structural: false,
    memberWdsMag: 6, anchorWdsMag: 5, anchorDepth: 1, sepArcsec: GAIA_BLEND_MAX_SEP_ARCSEC / 2, av: 0, ...overrides,
  };
}

describe('anchorMagIsCatalogued', () => {
  it('holds for a catalogued magnitude and never for a no-light anchor, which has none to dim', () => {
    expect(anchorMagIsCatalogued(makeStar({ vVia: 'gaia_riello' }))).toBe(true);
    expect(anchorMagIsCatalogued(makeStar({ vVia: 'gaia_riello', flags: FLAG_NO_LIGHT }))).toBe(false);
  });
});

describe('componentDepth', () => {
  it('counts designators, and ranks a compound below any single letter', () => {
    expect(['A', 'Aa', 'Aa1', 'AB', 'Aab'].map(componentDepth)).toEqual([1, 2, 3, 0, 0]);
  });
});

describe('dimAnchors', () => {
  it('judges every candidate once, and subtracts the member the fit puts inside a Gaia anchor\'s blend', () => {
    const anchor = makeStar({ x: 10, absmag: BLEND_MAG, vVia: 'gaia_riello', originKey: 'spine:anchor' });
    const inside = makeStar({ x: 10, absmag: 6, originKey: 'spine:inside' });
    const resolved = makeStar({ x: 10, absmag: 9, gaiaSourceId: '42' });
    const wide = makeStar({ x: 10, absmag: 9 });
    const cands = [candidate(inside), candidate(resolved), candidate(wide, { sepArcsec: 5 })];
    const stars = [anchor];
    const { verdicts, dims } = dimAnchors(cands, (i) => stars[i]);
    expect(verdicts.map((v) => [v.cand.member, v.verdict])).toEqual([
      [resolved, 'gaia-resolved'], [wide, 'beyond-separation'], [inside, 'subtracted'],
    ]);
    expect(dims.map((d) => d.members)).toEqual([['spine:inside']]);
    expect(anchor.absmag).toBeCloseTo(5, 10);
    expect(anchor.physicalRadius).toBe(dims[0].anchorRadius.rSun);
  });

  it('re-sizes a dust-dimmed anchor on its published temperature', () => {
    const routeOf = (publishedTeffK: number | null) => {
      const anchor = makeStar({ x: 10, absmag: BLEND_MAG, vVia: 'gaia_riello', publishedTeffK });
      return dimAnchors([candidate(makeStar({ x: 10, absmag: 6 }))], () => anchor).dims[0].anchorRadius.route;
    };
    expect([routeOf(7000), routeOf(null)]).toEqual(['published-teff', 'class-teff']);
  });

  describe('a pulsating anchor', () => {
    const flux = (mag: number) => Math.pow(10, -0.4 * mag);
    const split = (range: VRange, member: Partial<AnchorDimCandidate>, memberMag: number) => {
      const anchor = makeStar({ x: 10, absmag: middleOf(range), vVia: 'gcvs_middle', vRange: range });
      const companion = makeStar({ x: 10, absmag: memberMag });
      const { verdicts } = dimAnchors([candidate(companion, { structural: true, ...member })], () => anchor);
      return { anchor, companion, verdict: verdicts[0].verdict };
    };

    it.each([
      ['measured', { source: 'wds_mag' } as const, 7],
      ['known by its Δmag alone', { source: 'dmag_imputed', dmag: 1, anchorWdsMag: 3, memberWdsMag: 4 } as const, 6.25],
    ])('and a companion %s together run between GCVS\'s two magnitudes', (_, member, memberMag) => {
      const range = { max: 5, min: 5.5 };
      const { anchor, companion } = split(range, member, memberMag);
      const { max, min } = anchor.vRange!;
      for (const [alone, system] of [[max, range.max], [min, range.min]]) expect(flux(alone) + flux(companion.absmag)).toBeCloseTo(flux(system), 12);
      expect(anchor.absmag).toBeCloseTo(middleOf({ max, min }), 12);
      expect(min - max).toBeGreaterThan(range.min - range.max);
    });

    it('keeps its range beside a companion no fainter than its minimum, as Mira does', () => {
      const range = { max: 1.9, min: 10.4 };
      const { anchor, companion, verdict } = split(range, { source: 'wds_mag' }, 10.4);
      expect([verdict, anchor.vRange, anchor.absmag, companion.absmag]).toEqual(['skipped', range, middleOf(range), 10.4]);
      expect(split({ max: 5, min: 9 }, { source: 'dmag_imputed', dmag: 0, anchorWdsMag: 3, memberWdsMag: 3 }, 7).verdict).toBe('unapplied');
    });

    it('takes no member on a fit its swing is wider than', () => {
      expect(split({ max: 5, min: 6 }, { structural: false, source: 'wds_mag' }, 7).verdict).toBe('unfit');
    });
  });

  it('leaves the anchor alone when "anchor alone" already fits', () => {
    const anchor = makeStar({ x: 10, absmag: 5, vVia: 'gaia_riello' });
    const faint = makeStar({ x: 10, absmag: 15 });
    const { verdicts, dims } = dimAnchors([candidate(faint, { memberWdsMag: 15 })], () => anchor);
    expect(verdicts.map((v) => v.verdict)).toEqual(['outside']);
    expect(dims).toEqual([]);
    expect(anchor.absmag).toBe(5);
  });

  it('re-splits a Δmag member by its Δ against "anchor alone", restoring the anchor\'s own light', () => {
    const anchor = makeStar({ x: 10, absmag: BLEND_MAG, vVia: 'gaia_riello' });
    const member = makeStar({ x: 10, absmag: 99 });
    const { verdicts, dims } = dimAnchors([candidate(member, { source: 'dmag_imputed' })], () => anchor);
    expect(verdicts.map((v) => v.verdict)).toEqual(['re-split']);
    expect(anchor.absmag).toBeCloseTo(5, 10);
    expect(member.absmag).toBeCloseTo(6, 10);
    expect(dims[0].reSplit[0].absmag).toBe(member.absmag);
  });

  it('refuses a fit whose best hypothesis still misses the anchor, and one with nothing to compare', () => {
    const anchor = makeStar({ x: 10, absmag: 5, vVia: 'gaia_riello' });
    const missing = candidate(makeStar({ x: 10 }), { source: 'dmag_imputed', memberWdsMag: 8, anchorWdsMag: 6 });
    const blank = candidate(makeStar({ x: 10 }), {
      source: 'dmag_imputed', memberWdsMag: null, anchorWdsMag: null, dmag: null,
    });
    expect(dimAnchors([missing], () => anchor).verdicts.map((v) => v.verdict)).toEqual(['misfit']);
    expect(dimAnchors([blank], () => anchor).verdicts.map((v) => v.verdict)).toEqual(['unfit']);
    expect(anchor.absmag).toBe(5);
  });

  it('applies a printed-tier structural member without the fit, skipping one as bright as the blend', () => {
    const anchor = makeStar({ x: 10, absmag: BLEND_MAG, vVia: 'printed_hip' });
    const bright = candidate(makeStar({ x: 10, absmag: 4 }), { structural: true, sepArcsec: null });
    const noDelta = candidate(makeStar({ x: 10 }), {
      structural: true, source: 'dmag_imputed', memberWdsMag: null, anchorWdsMag: null, dmag: null,
    });
    const { verdicts, dims } = dimAnchors([bright, noDelta], () => anchor);
    expect(verdicts.map((v) => v.verdict)).toEqual(['skipped', 'unapplied']);
    expect(dims).toEqual([]);
    expect(anchor.absmag).toBe(BLEND_MAG);
  });
});
