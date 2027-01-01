import { describe, expect, it } from 'vitest';

import { sourceRowRef } from '../../../util/sources/row-ref-pure';
import { GAIA_TYC_XMATCH } from '../../parse/gaia-tyc-xmatch-source';
import { tycho2Row } from '../../tycho2-fixture';
import { TYCHO2 } from '../../tycho2-source';
import { resolveColourIndex } from '../colour-index-pure';
import { calibratedPhotometry, type GaiaPhotometry } from './gaia-photometry-pure';
import { photometry, PHOTOMETRY_REF } from '../photometry-fixture';
import {
  correctedFluxExcess, EDR3_ZERO_POINT, EXCESS_LOCUS, MIXED_COLOUR_EXCESS, RIELLO_BP_RP_FROM_BT_VT_COEFFS, RIELLO_G_MINUS_VT_COEFFS,
  RIELLO_BT_VT_GIANT_ONLY, RIELLO_BT_VT_MIN, separatedColour, starColour, separatedEntries, matchedEntries, tycho2ColourOf,
} from './star-colour-pure';
import { resolveVMagnitude } from '../v-magnitude-pure';

const excess = (p: GaiaPhotometry): number => correctedFluxExcess(calibratedPhotometry(p)!);

/** pi Aql A and B, 1.4 arcsec apart: Gaia DR3 and Tycho-2 1066-3553, with V from Hipparcos's per-component Hp. */
const PI_AQL = {
  A: {
    gaia: photometry({ gMag: 6.036328, bpMag: 6.218755, rpMag: 5.306313 }), hipparcosV: 6.324,
    tycho2: tycho2Row('1066-3553-2', { btMag: 7.442, btMagError: 0.015, vtMag: 6.336, vtMagError: 0.01, nearestEntryArcsec: 1.4 }),
  },
  B: {
    gaia: photometry({ gMag: 6.785214, bpMag: 6.398796, rpMag: 5.924928 }), hipparcosV: 6.745,
    tycho2: tycho2Row('1066-3553-1', { btMag: 6.814, btMagError: 0.015, vtMag: 6.754, vtMagError: 0.01, nearestEntryArcsec: 1.4 }),
  },
};

describe('the published constants', () => {
  it('carries Riello 2021\'s zero points, excess locus and BT−VT relation', () => {
    expect(EDR3_ZERO_POINT).toEqual({ g: 25.6874, bp: 25.3385, rp: 24.7479 });
    expect(EXCESS_LOCUS.map(({ below, coeffs }) => [below, ...coeffs])).toEqual([
      [0.5, 1.154360, 0.033772, 0.032277], [4, 1.162004, 0.011464, 0.049255, -0.005879], [Infinity, 1.057572, 0.140537],
    ]);
    expect([...RIELLO_BP_RP_FROM_BT_VT_COEFFS]).toEqual([0.02621, 1.458, -0.6176, 0.1817]);
    expect([...RIELLO_G_MINUS_VT_COEFFS]).toEqual([-0.01072, -0.2870, 0.05807, -0.06791]);
    expect([RIELLO_BT_VT_MIN, RIELLO_BT_VT_GIANT_ONLY]).toEqual([-0.2, 1.7]);
  });
});

describe('correctedFluxExcess', () => {
  it('is near zero on an isolated star (Gaia DR3 7632157690368)', () => {
    expect(Math.abs(excess({ gMag: 8.068802, bpMag: 8.554075, rpMag: 7.419995 }))).toBeLessThan(0.02);
  });

  it('reads the neighbour\'s light in both of pi Aql\'s colours', () => {
    expect(excess(PI_AQL.A.gaia)).toBeCloseTo(0.229, 2);
    expect(excess(PI_AQL.B.gaia)).toBeCloseTo(0.787, 2);
  });
});

describe('separatedColour', () => {
  const split = { btMag: 9.6, btMagError: 0.02, vtMag: 9, vtMagError: 0.02, nearestEntryArcsec: 2 };
  const of = (over: Partial<typeof split> | { nearestEntryArcsec: null }) => separatedColour(tycho2Row('1-1-1', { ...split, ...over }));

  it('turns a split entry\'s BT−VT into BP−RP, citing the entry', () => {
    expect(of({})).toEqual({ bpMinusRp: expect.closeTo(0.02621 + 1.458 * 0.6 - 0.6176 * 0.36 + 0.1817 * 0.216, 10), gMag: expect.closeTo(9 - 0.01072 - 0.2870 * 0.6 + 0.05807 * 0.36 - 0.06791 * 0.216, 10), evidence: [sourceRowRef(TYCHO2, '1-1-1')] });
  });

  it('is null where Tycho-2 lists no entry that near, since its light is then the pair\'s', () => {
    expect(of({ nearestEntryArcsec: null })).toBeNull();
    expect(of({ nearestEntryArcsec: 3.6 })).toBeNull();
    expect(separatedColour(undefined)).toBeNull();
  });

  it('is null on a missing band, a poor colour, or one outside the relation', () => {
    expect(separatedColour(tycho2Row('1-1-1', { ...split, btMag: null }))).toBeNull();
    expect(of({ btMagError: 0.1 })).toBeNull();
    expect(of({ btMag: 8.7 })).toBeNull();
    expect(of({ btMag: 10.8 })).toBeNull();
  });
});

describe('tycho2ColourOf', () => {
  const near = (tyc: string) => [tyc, { ...PI_AQL.B.tycho2, ref: sourceRowRef(TYCHO2, tyc) }] as const;
  const tycho2 = new Map([near('1-1-1'), near('1-1-2'), near('2-1-1'), near('2-1-2'), ['3-1-1', tycho2Row('3-1-1', { btMag: 9.6, vtMag: 9 })] as const]);
  const matches = new Map([['1-1-1', 'A'], ['1-1-2', 'B'], ['2-1-1', 'C'], ['2-1-2', 'C'], ['3-1-1', 'D']]);

  const B_MATCH = { tyc: '1-1-2', ref: sourceRowRef(GAIA_TYC_XMATCH, '1-1-2') };

  it('matches a source to its one separated entry, never one another record owns nor one of two', () => {
    const separated = separatedEntries(tycho2);
    expect([...separated]).toEqual(['1-1-1', '1-1-2', '2-1-1', '2-1-2']);
    expect([...matchedEntries(separated, [{ tyc: '1-1-1' }, { tyc: null }], matches, GAIA_TYC_XMATCH)]).toEqual([['B', B_MATCH]]);
    expect([...matchedEntries(separated, [{ tyc: '2-1-1' }], matches, GAIA_TYC_XMATCH)].map(([source]) => source)).toEqual(['A', 'B']);
  });

  it('reads the star\'s own TYC first, and the match only where it has none', () => {
    const entries = { tycho2, matched: new Map([['B', B_MATCH]]) };
    expect(tycho2ColourOf({ sourceId: 'B', tyc: '1-1-1' }, entries)?.evidence).toEqual([sourceRowRef(TYCHO2, '1-1-1')]);
    expect(tycho2ColourOf({ sourceId: 'B', tyc: null }, entries)?.evidence).toEqual([sourceRowRef(TYCHO2, '1-1-2'), B_MATCH.ref]);
    expect(tycho2ColourOf({ sourceId: 'B', tyc: '3-1-1' }, entries)).toBeNull();
    expect(tycho2ColourOf({ sourceId: null, tyc: null }, entries)).toBeNull();
  });
});

describe('starColour', () => {
  const clean = photometry({ gMag: 8.068802, bpMag: 8.554075, rpMag: 7.419995 });
  const tycho2 = separatedColour(PI_AQL.B.tycho2)!;

  it('keeps Gaia\'s colour on an unmixed star, whatever Tycho-2 offers', () => {
    expect(excess(clean)).toBeLessThan(MIXED_COLOUR_EXCESS);
    expect(starColour(clean, tycho2)).toMatchObject({ colourFrom: 'gaia', evidence: [PHOTOMETRY_REF] });
  });

  // The companion of 22 PsA (HIP 112948), whose cross-match names 22 PsA's own entry; and HIP 108448, whose own TYC names its fainter neighbour.
  it.each([
    ['Gaia DR3 6602839458218256896', { gMag: 8.0, bpMag: 7.5, rpMag: 6.62 }, { btMag: 5.08, vtMag: 5.03 }],
    ['HIP 108448', { gMag: 7.95, bpMag: 7.6, rpMag: 7.1 }, { btMag: 9.79, vtMag: 9.59 }],
  ])('keeps Gaia\'s colour where the entry is too bright or faint to be the star\'s own light (%s)', (_, bands, entry) => {
    const star = photometry(bands);
    const other = separatedColour(tycho2Row('1-1-1', { ...entry, btMagError: 0.01, vtMagError: 0.01, nearestEntryArcsec: 1.5 }));
    expect(excess(star)).toBeGreaterThan(MIXED_COLOUR_EXCESS);
    expect(other).not.toBeNull();
    expect(starColour(star, other)).toMatchObject({ colourFrom: 'gaia' });
  });

  it('keeps Gaia\'s mixed colour where Tycho-2 offers none', () => {
    expect(starColour(PI_AQL.B.gaia, null)).toMatchObject({ colourFrom: 'gaia', bpMinusRp: expect.closeTo(0.473868, 6) });
  });

  it('keeps Gaia\'s colour past the giant-only bound, where BT−VT stops tracking it (HIP 30546 A)', () => {
    const giant = photometry({ gMag: 6.708310, bpMag: 8.739693, rpMag: 5.234948 });
    expect(excess(giant)).toBeGreaterThan(MIXED_COLOUR_EXCESS);
    expect(starColour(giant, tycho2)).toMatchObject({ colourFrom: 'gaia' });
  });

  it('is null on a row no relation applies to', () => {
    expect(starColour(photometry({ bpMag: null }), tycho2)).toBeNull();
  });
});

describe('a mixed colour through both cascades', () => {
  const resolve = ({ gaia, tycho2 }: (typeof PI_AQL)['A']) => {
    const sources = { photometry: gaia, tycho2Colour: separatedColour(tycho2) };
    return {
      v: resolveVMagnitude({ ...sources, printed: null, curatedV: null }),
      ci: resolveColourIndex({ ...sources, gspc: null, printedHipBv: null, apsisTeff: null, spectralCi: null }),
    };
  };

  it.each(['A', 'B'] as const)('puts pi Aql %s within 0.1 mag of its Hipparcos V', (letter) => {
    const { v } = resolve(PI_AQL[letter]);
    if (v.via !== 'gaia_riello') throw new Error(`answered by ${v.via}`);
    expect(v.value.colourFrom).toBe('tycho2');
    expect(Math.abs(v.value.vMag - PI_AQL[letter].hipparcosV)).toBeLessThan(0.1);
  });

  it('cites both rows for V and for B−V, since Gaia\'s said the colour was mixed', () => {
    const { v, ci } = resolve(PI_AQL.B);
    expect(v).toMatchObject({ evidence: [PHOTOMETRY_REF, PI_AQL.B.tycho2.ref] });
    expect(ci).toMatchObject({ via: 'gaia_relation', value: { bMinusV: expect.closeTo(0.038, 3), colourFrom: 'tycho2' }, evidence: [PHOTOMETRY_REF, PI_AQL.B.tycho2.ref] });
  });
});
