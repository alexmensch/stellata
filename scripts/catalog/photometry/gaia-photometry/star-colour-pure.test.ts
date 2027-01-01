import { describe, expect, it } from 'vitest';

import { sourceRowRef } from '../../../util/sources/row-ref-pure';
import { GAIA_TYC_XMATCH } from '../../parse/gaia-tyc-xmatch-source';
import { tycho2Row } from '../../tycho2-fixture';
import { TYCHO2 } from '../../tycho2-source';
import { resolveColourIndex } from '../colour-index-pure';
import { calibratedPhotometry, type GaiaPhotometry } from './gaia-photometry-pure';
import { photometry, PHOTOMETRY_REF, PI_AQL } from '../photometry-fixture';
import {
  gaiaColourError, possibleColours, RIELLO_BP_RP_FROM_BT_VT_SIGMA, EDR3_ZERO_POINT, EXCESS_LOCUS,  RIELLO_BP_RP_FROM_BT_VT_COEFFS, RIELLO_G_MINUS_VT_COEFFS,
  RIELLO_BT_VT_GIANT_ONLY, RIELLO_BT_VT_MIN, separatedColour, starColour, separatedEntries, matchedEntries, tycho2ColourOf,
} from './star-colour-pure';
import { resolveVMagnitude } from '../v-magnitude-pure';

const possible = (p: GaiaPhotometry) => possibleColours(calibratedPhotometry(p)!);
const errorOf = (p: GaiaPhotometry): number => gaiaColourError(calibratedPhotometry(p)!);

describe('the published constants', () => {
  it('carries Riello 2021\'s zero points, excess locus and BT−VT relation', () => {
    expect(EDR3_ZERO_POINT).toEqual({ g: 25.6874, bp: 25.3385, rp: 24.7479 });
    expect(EXCESS_LOCUS.map(({ below, coeffs }) => [below, ...coeffs])).toEqual([
      [0.5, 1.154360, 0.033772, 0.032277], [4, 1.162004, 0.011464, 0.049255, -0.005879], [Infinity, 1.057572, 0.140537],
    ]);
    expect([...RIELLO_BP_RP_FROM_BT_VT_COEFFS]).toEqual([0.02621, 1.458, -0.6176, 0.1817]);
    expect([...RIELLO_G_MINUS_VT_COEFFS]).toEqual([-0.01072, -0.2870, 0.05807, -0.06791]);
    expect(RIELLO_BP_RP_FROM_BT_VT_SIGMA).toBe(0.06834);
    expect([RIELLO_BT_VT_MIN, RIELLO_BT_VT_GIANT_ONLY]).toEqual([-0.2, 1.7]);
  });
});

describe('possibleColours', () => {
  it('is Gaia\'s colour alone where there is no excess light (Gaia DR3 7632157690368, its BP 0.02 fainter)', () => {
    const clean = { gMag: 8.068802, bpMag: 8.574075, rpMag: 7.439995 };
    expect(possible(clean)).toEqual([clean.bpMag - clean.rpMag, clean.bpMag - clean.rpMag]);
    expect(errorOf(clean)).toBe(0);
  });

  it('spans what either of pi Aql\'s stars can be, each side of Gaia\'s blended colour', () => {
    const [a, b] = [possible(PI_AQL.A.gaia), possible(PI_AQL.B.gaia)];
    expect([a[0], a[1]]).toEqual([expect.closeTo(0.51, 2), expect.closeTo(1.31, 2)]);
    expect([b[0], b[1]]).toEqual([-0.5, expect.closeTo(1.63, 2)]);
  });

  it('is an error from a neighbour of any colour, so it grows with the excess', () => {
    expect(errorOf(PI_AQL.A.gaia)).toBeCloseTo(0.233, 3);
    expect(errorOf(PI_AQL.B.gaia)).toBeCloseTo(0.622, 3);
  });
});

describe('separatedColour', () => {
  const split = { btMag: 9.6, btMagError: 0.02, vtMag: 9, vtMagError: 0.02, nearestEntryArcsec: 2 };
  const of = (over: Partial<typeof split> | { nearestEntryArcsec: null }) => separatedColour(tycho2Row('1-1-1', { ...split, ...over }));

  it('turns a split entry\'s BT−VT into BP−RP, citing the entry', () => {
    expect(of({})).toEqual({ bpMinusRp: expect.closeTo(0.02621 + 1.458 * 0.6 - 0.6176 * 0.36 + 0.1817 * 0.216, 10), bpMinusRpError: expect.closeTo(Math.hypot(0.06834, (1.458 - 2 * 0.6176 * 0.6 + 3 * 0.1817 * 0.36) * Math.hypot(0.02, 0.02)), 10), gMag: expect.closeTo(9 - 0.01072 - 0.2870 * 0.6 + 0.05807 * 0.36 - 0.06791 * 0.216, 10), evidence: [sourceRowRef(TYCHO2, '1-1-1')] });
  });

  it('is null where Tycho-2 lists no entry that near, since its light is then the pair\'s', () => {
    expect(of({ nearestEntryArcsec: null })).toBeNull();
    expect(of({ nearestEntryArcsec: 3.6 })).toBeNull();
    expect(separatedColour(undefined)).toBeNull();
  });

  it('is null on a missing band or error, or a colour outside the relation', () => {
    expect(separatedColour(tycho2Row('1-1-1', { ...split, btMag: null }))).toBeNull();
    expect(separatedColour(tycho2Row('1-1-1', { ...split, btMagError: null }))).toBeNull();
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

  it('takes the colour with the smaller error: Gaia\'s on an unmixed star, Tycho-2\'s on either of pi Aql', () => {
    expect(starColour({ ...clean, bpMag: 8.574075, rpMag: 7.439995 }, tycho2)).toMatchObject({ colourFrom: 'gaia', evidence: [PHOTOMETRY_REF] });
    for (const star of [PI_AQL.A, PI_AQL.B]) expect(starColour(star.gaia, separatedColour(star.tycho2))).toMatchObject({ colourFrom: 'tycho2' });
  });

  it('keeps Gaia\'s mixed colour where Tycho-2 offers none', () => {
    expect(starColour(PI_AQL.B.gaia, null)).toMatchObject({ colourFrom: 'gaia', bpMinusRp: expect.closeTo(0.473868, 6) });
  });

  // An entry of other light misses the star's own G, and by how much it misses is part of its error.
  it.each([
    ['the companion of 22 PsA, matched to 22 PsA\'s own entry', { gMag: 8.0, bpMag: 7.5, rpMag: 6.62 }, { btMag: 5.08, vtMag: 5.03 }],
    ['HIP 108448, whose TYC names its fainter neighbour', { gMag: 7.95, bpMag: 7.6, rpMag: 7.1 }, { btMag: 9.79, vtMag: 9.59 }],
    ['HIP 30546, a red giant', { gMag: 6.708310, bpMag: 8.739693, rpMag: 5.234948 }, { btMag: 10.52, vtMag: 9.04 }],
  ])('keeps Gaia\'s colour for %s', (_, bands, entry) => {
    const other = separatedColour(tycho2Row('1-1-1', { ...entry, btMagError: 0.01, vtMagError: 0.01, nearestEntryArcsec: 1.5 }));
    expect(other).not.toBeNull();
    expect(errorOf(bands)).toBeGreaterThan(0);
    expect(starColour(photometry(bands), other)).toMatchObject({ colourFrom: 'gaia' });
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
