import { describe, expect, it } from 'vitest';

import { DUST_DIMMED_PUBLISHED } from '../../parse/gcvs/dust-dimmed-source';
import {
  GAIA_G_MINUS_B_BP_RP_MAX,
  GAIA_G_MINUS_B_BP_RP_MIN,
  GAIA_G_MINUS_B_COEFFS,
  GAIA_G_MINUS_B_GIANT_ONLY_BP_RP,
  GAIA_G_MINUS_B_SIGMA,
  GSPC_BP_RP_MAX,
  gaiaBMinusV,
  gaiaGMinusB,
  gspcBMinusV,
  resolveColourIndex,
  ciIsObserved,
} from './colour-index-pure';
import { rielloGMinusV } from '../v-magnitude-pure';
import { GAIA_PHOTOMETRY_SATURATION_G, RIELLO_BP_RP_MIN, type GatedValue } from '../gaia-photometry/gaia-photometry-pure';
import { PHOTOMETRY_REF, atColour, photometry, printedHipTable } from '../photometry-fixture';
import { GAIA_GSPC } from './gspc-source';
import { HIP_PHOTOMETRY } from '../hip-photometry-source';
import { GAIA_APSIS } from '../../record/gaia-apsis-source';
import { SIMBAD_SPTYPE } from '../../spectral/simbad-sptype-source';
import { sourceRowRef } from '../../../util/sources/row-ref-pure';

const GSPC_REF = sourceRowRef(GAIA_GSPC, '1000');
const HIP_REF = sourceRowRef(HIP_PHOTOMETRY, 7);
const APSIS_REF = sourceRowRef(GAIA_APSIS, '1000');
const SPECTRAL_REF = sourceRowRef(SIMBAD_SPTYPE, 3);

const UNCALIBRATED = { kind: 'refused', reason: 'uncalibrated' } as const;
const OUT_OF_RANGE = { kind: 'refused', reason: 'colour_out_of_range' } as const;

/** The value of a gate expected to pass; a refusal fails the test. */
function valueOf(gated: GatedValue): number {
  if (gated.kind === 'refused') throw new Error(`refused: ${gated.reason}`);
  return gated.value;
}

describe('Gaia DR3 Table 5.9 G−B relation', () => {
  // The literals ARE the assertion: these are the published values, so the
  // test cannot import them from the module under test — a transcription
  // slip is exactly the failure it catches.
  it('carries the published coefficients, sigma and validity range', () => {
    expect([...GAIA_G_MINUS_B_COEFFS]).toEqual([
      0.01448, -0.6874, -0.3604, 0.06718, -0.006061,
    ]);
    expect(GAIA_G_MINUS_B_SIGMA).toBe(0.0633);
    expect(GAIA_G_MINUS_B_BP_RP_MIN).toBe(-0.5);
    expect(GAIA_G_MINUS_B_BP_RP_MAX).toBe(4.0);
    expect(GAIA_G_MINUS_B_GIANT_ONLY_BP_RP).toBe(1.75);
  });

  it('evaluates to the constant term at zero colour', () => {
    expect(gaiaGMinusB(0)).toBeCloseTo(0.01448, 12);
  });

  it('evaluates the quartic in ascending powers of BP−RP', () => {
    const x = 1.2;
    expect(gaiaGMinusB(x)).toBeCloseTo(
      0.01448 - 0.6874 * x - 0.3604 * x ** 2 + 0.06718 * x ** 3 - 0.006061 * x ** 4,
      12,
    );
  });
});

describe('gaiaBMinusV', () => {
  it('is the difference of the two Table 5.9 relations', () => {
    const x = 0.8;
    expect(valueOf(gaiaBMinusV({ bpMinusRp: x }))).toBeCloseTo(rielloGMinusV(x) - gaiaGMinusB(x), 12);
  });

  // Solar BP−RP is 0.82 (Casagrande 2018
  // (/data/papers/index.md#casagrande2018)); the true solar B−V is
  // 0.65, so this pins both the sign of the difference and the ~0.05 mag
  // offset the |Δci| distribution in README.md#the-ci-cascade reports.
  it('lands near the solar B−V at the solar colour', () => {
    const solar = valueOf(gaiaBMinusV({ bpMinusRp: 0.82 }));
    expect(solar).toBeGreaterThan(0.55);
    expect(solar).toBeLessThan(0.65);
  });

  it('reddens monotonically across the accepted range', () => {
    const blue = valueOf(gaiaBMinusV({ bpMinusRp: 0.0 }));
    const mid = valueOf(gaiaBMinusV({ bpMinusRp: 0.9 }));
    const red = valueOf(gaiaBMinusV({ bpMinusRp: 1.7 }));
    expect(blue).toBeLessThan(mid);
    expect(mid).toBeLessThan(red);
  });

  it('stops at the giant-only bound rather than the relation’s stated max', () => {
    expect(gaiaBMinusV({ bpMinusRp: GAIA_G_MINUS_B_GIANT_ONLY_BP_RP }).kind).toBe('value');
    expect(gaiaBMinusV({ bpMinusRp: GAIA_G_MINUS_B_GIANT_ONLY_BP_RP + 0.001 })).toEqual(OUT_OF_RANGE);
    expect(gaiaBMinusV({ bpMinusRp: GAIA_G_MINUS_B_BP_RP_MAX - 0.5 })).toEqual(OUT_OF_RANGE);
  });

  // Both relations state the same blue end, so the difference has one bound —
  // asserting they agree is what would catch a revision moving only one.
  it('rejects colours below the blue bound the two relations share', () => {
    expect(GAIA_G_MINUS_B_BP_RP_MIN).toBe(RIELLO_BP_RP_MIN);
    expect(gaiaBMinusV({ bpMinusRp: RIELLO_BP_RP_MIN }).kind).toBe('value');
    expect(gaiaBMinusV({ bpMinusRp: RIELLO_BP_RP_MIN - 0.001 })).toEqual(OUT_OF_RANGE);
  });
});

describe('gspcBMinusV', () => {
  const synthetic = (bMinusV: number, inValidatedRange = false) =>
    ({ bMinusV, inValidatedRange, ref: GSPC_REF });
  const value = (bMinusV: number) => ({ kind: 'value', value: bMinusV });

  it('carries the measured colour bound, which is NOT the archive flag bound', () => {
    // 3.0 is where |Δ| against printed I/239 B−V breaks (0.043 → 0.135); the
    // flag's own bound is 2.6. README.md#why-the-gspc-tier-does-not-gate-on-the-flag
    // carries the distribution.
    expect(GSPC_BP_RP_MAX).toBe(3.0);
  });

  it('takes the synthetic colour up to the bound and drops it past', () => {
    expect(gspcBMinusV(atColour(2.9), synthetic(2.1))).toEqual(value(2.1));
    expect(gspcBMinusV(atColour(GSPC_BP_RP_MAX), synthetic(2.1))).toEqual(value(2.1));
    expect(gspcBMinusV(atColour(3.01), synthetic(2.1))).toEqual(OUT_OF_RANGE);
  });

  it('never gates on the archive flag, and fails the build where the flag claims a row it serves', () => {
    expect(gspcBMinusV(atColour(2.0), synthetic(1.6, false))).toEqual(value(1.6));
    expect(gspcBMinusV(atColour(3.5), synthetic(1.6, true))).toEqual(OUT_OF_RANGE);
    expect(() => gspcBMinusV(atColour(2.0), synthetic(1.6, true))).toThrow(/flag moved upstream/);
  });

  it('keeps a colour blue of the flag box, which is bounded on one side only', () => {
    // The nine catalogue rows blue of −0.5 all reach printed first, so a blue
    // gate would only ever cost a measured colour — README.md#why-the-gspc-tier-does-not-gate-on-the-flag.
    expect(gspcBMinusV(atColour(-1.0), synthetic(-0.33))).toEqual(value(-0.33));
  });

  it('refuses a saturated source — its BP/RP spectrum came off the same CCDs', () => {
    const saturated = photometry({ gMag: GAIA_PHOTOMETRY_SATURATION_G - 0.1 });
    expect(gspcBMinusV(saturated, synthetic(2.0))).toEqual(UNCALIBRATED);
  });

  it('refuses a GSPC row with no broadband colour to bound-check it against', () => {
    expect(gspcBMinusV(null, synthetic(2.0))).toEqual(UNCALIBRATED);
  });
});

describe('resolveColourIndex cascade', () => {
  const sources = (overrides: Partial<Parameters<typeof resolveColourIndex>[0]> = {}) => ({
    tycho2Colour: null,
    photometry: null,
    gspc: { bMinusV: 2.1, inValidatedRange: false, ref: GSPC_REF },
    printedHipBv: printedHipTable([[7, 1.2]]).get(7)!,
    apsisTeff: null,
    publishedTeff: null,
    spectralCi: { value: 1.4, evidence: [SPECTRAL_REF] },
    clearer: null,
    ...overrides,
  });

  it('takes the Gaia relation when it applies, marked observed', () => {
    const r = resolveColourIndex(sources({ photometry: atColour(0.8) }));
    expect(r).toEqual({ via: 'gaia_relation', value: { bMinusV: expect.closeTo(valueOf(gaiaBMinusV({ bpMinusRp: 0.8 })), 12), tycho2Weight: null }, evidence: [PHOTOMETRY_REF], refusals: [] });
    expect(ciIsObserved(r.via)).toBe(true);
  });

  it('prefers the printed colour over the synthetic one', () => {
    // The inversion of the contract's stated order — the synthetic tier runs
    // outside the standardisation that ties it to the ground system, and
    // every corpus row carrying both prefers printed.
    expect(resolveColourIndex(sources({ photometry: atColour(2.5) }))).toMatchObject({
      via: 'printed_hip_bv', value: { bMinusV: 1.2 }, evidence: [HIP_REF],
    });
    expect(ciIsObserved('printed_hip_bv')).toBe(true);
  });

  it('falls to the synthetic colour where no printed one exists', () => {
    expect(resolveColourIndex(sources({ photometry: atColour(2.5), printedHipBv: null })))
      .toMatchObject({ via: 'gspc', value: { bMinusV: 2.1 }, evidence: [GSPC_REF] });
    expect(ciIsObserved('gspc')).toBe(true);
  });

  it('skips a non-finite printed colour rather than propagating it', () => {
    expect(resolveColourIndex(sources({ photometry: atColour(2.5), printedHipBv: { value: NaN, ref: HIP_REF } })))
      .toMatchObject({ via: 'gspc', value: { bMinusV: 2.1 } });
  });

  it('skips the synthetic tier past its bound and with no photometry row', () => {
    const noPrinted = { printedHipBv: null } as const;
    expect(resolveColourIndex(sources({ ...noPrinted, photometry: atColour(3.5) })).via)
      .toBe('spectral_derived');
    // No broadband colour means the bound cannot be evaluated, so the tier is
    // skipped even though the pull carries a value.
    expect(resolveColourIndex(sources(noPrinted)).via).toBe('spectral_derived');
  });

  // The derived tier is intrinsic — de-extinction must not redden it a second
  // time (companionCiIsObserved gates on the same contract).
  it('derives the spectral colour only for a no-Apsis star, marked intrinsic', () => {
    expect(resolveColourIndex(sources({ gspc: null, printedHipBv: null })))
      .toEqual({ via: 'spectral_derived', value: { bMinusV: 1.4 }, evidence: [SPECTRAL_REF], refusals: [] });
    expect(ciIsObserved('spectral_derived')).toBe(false);
    expect(resolveColourIndex(sources({ gspc: null, printedHipBv: null, apsisTeff: { value: 5200, ref: APSIS_REF } })))
      .toEqual({
        via: 'none',
        refusals: [{ tier: 'spectral_derived', reason: 'apsis_teff_renders', ref: APSIS_REF }],
      });
  });

  it('reaches none when the class yields no derivable colour, and none is intrinsic', () => {
    expect(resolveColourIndex(sources({ gspc: null, printedHipBv: null, spectralCi: null })))
      .toEqual({ via: 'none', refusals: [] });
    expect(ciIsObserved('none')).toBe(false);
  });

  it('refuses a saturated source and a missing band as uncalibrated', () => {
    for (const bands of [{ gMag: GAIA_PHOTOMETRY_SATURATION_G - 0.1 }, { bpMag: null }]) {
      expect(resolveColourIndex(sources({ photometry: photometry(bands) })).refusals)
        .toEqual([{ tier: 'gaia_relation', reason: 'uncalibrated', ref: PHOTOMETRY_REF }]);
    }
  });

  describe('for a dust-dimmed star', () => {
    it('takes the printed colour over the Gaia relation where Hipparcos read it brighter', () => {
      expect(resolveColourIndex(sources({ photometry: atColour(1.6), clearer: 'hipparcos' }))).toEqual({
        via: 'printed_hip_bv', value: { bMinusV: 1.2 }, evidence: [HIP_REF],
        refusals: [{ tier: 'gaia_relation', reason: 'dimmed_by_dust', ref: PHOTOMETRY_REF }],
      });
    });

    it('takes either Gaia colour over the printed one where Gaia read it brighter', () => {
      expect(resolveColourIndex(sources({ photometry: atColour(0.8), clearer: 'gaia' })).via).toBe('gaia_relation');
      expect(resolveColourIndex(sources({ photometry: atColour(2.2), clearer: 'gaia' }))).toEqual({
        via: 'gspc', value: { bMinusV: 2.1 }, evidence: [GSPC_REF],
        refusals: [
          { tier: 'gaia_relation', reason: 'colour_out_of_range', ref: PHOTOMETRY_REF },
          { tier: 'printed_hip_bv', reason: 'dimmed_by_dust', ref: HIP_REF },
        ],
      });
    });

    it('derives no class colour where a published temperature is drawn', () => {
      const ref = sourceRowRef(DUST_DIMMED_PUBLISHED, { name: 'WX CrA', quantity: 'teff_k' });
      expect(resolveColourIndex(sources({ gspc: null, printedHipBv: null, publishedTeff: { value: 5300, ref } })))
        .toEqual({ via: 'none', refusals: [{ tier: 'spectral_derived', reason: 'published_teff_renders', ref }] });
    });

    it('falls to the other catalogue where the clearer one states no colour', () => {
      expect(resolveColourIndex(sources({ photometry: atColour(0.8), printedHipBv: null, clearer: 'hipparcos' })).via).toBe('gaia_relation');
    });
  });

  it('names every candidate it passed over, on whichever tier it lands', () => {
    expect(resolveColourIndex(sources({
      photometry: atColour(3.5), printedHipBv: { value: NaN, ref: HIP_REF }, apsisTeff: { value: 5200, ref: APSIS_REF },
    })).refusals).toEqual([
      { tier: 'gaia_relation', reason: 'colour_out_of_range', ref: PHOTOMETRY_REF },
      { tier: 'printed_hip_bv', reason: 'non_finite', ref: HIP_REF },
      { tier: 'gspc', reason: 'colour_out_of_range', ref: GSPC_REF },
      { tier: 'spectral_derived', reason: 'apsis_teff_renders', ref: APSIS_REF },
    ]);
  });
});
