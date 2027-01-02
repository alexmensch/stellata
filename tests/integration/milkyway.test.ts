import { afterAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { makeFrameExposure } from '../../src/client/scene/frame-ctx-mock';
import {
  GC_SIGHTLINE_COLUMN,
  GC_SIGHTLINE_MAG_ARCSEC2,
  MilkyWay,
} from '../../src/client/milkyway/milkyway';
import {
  BULGE_COLOR_RGB,
  BULGE_COMPONENT,
  DISC_COMPONENT,
  type MilkywayComponent,
  componentColumnRgb,
  BULGE_DENSITY0,
  BULGE_TINT_RGB,
  BULGE_VOLUME_INTEGRAL,
  DEFAULT_EXTINCTION_STRENGTH,
  DISC_COLOR_RGB,
  DISC_DENSITY0,
  DISC_HALF_THICKNESS_PC,
  DISC_SCALE_HEIGHT_PC,
  DISC_SCALE_LENGTH_PC,
  DISC_THICK_DENSITY_FRACTION,
  DISC_THICK_SCALE_HEIGHT_PC,
  DISC_TINT_RGB,
  DISC_VOLUME_INTEGRAL,
  LOCAL_DUST_RATE_MAG_PER_KPC,
  MAG_PER_TAU,
  SOL_GALACTOCENTRIC_PC,
  STEPS,
  type Vec3,
  componentLuminanceShare,
  discVerticalProfile,
  dustTauVPerPc,
  foregroundDustTauRgb,
  galacticDirection,
  sightlineColumn,
  sightlineSurfaceBrightness,
} from '../../src/astro-core/milkyway/column/milkyway-column-pure';
import { R0_PC } from '../../src/astro-core/galactic-coords';
import {
  ABSOLUTE_MAGNITUDE_DISTANCE_PC,
  fluxNumber,
} from '../../src/astro-core/emission/density0-solver-pure';
import { LG_OVERRIDES } from '../../scripts/local-group/lg-overrides-source';
import { AV_PER_EZGR } from '../../src/astro-core/baker-constants';
import {
  BULGE_COLOUR_INDEX_BV,
  BULGE_TO_TOTAL_LIGHT_V,
  DISC_COLOUR_INDEX_BV,
  GALAXY_TOTAL_ABSMAG_V,
  LEINERT_TOTAL_STARLIGHT_MAG_ARCSEC2,
  NGP_DIFFUSE_RESIDUAL_MAG_ARCSEC2,
  RESOLVED_CATALOGUE_MAG_ARCSEC2,
} from '../../src/astro-core/milkyway/calibration/diffuse-reference';
import {
  SHIPPED_RESOLVED_HOLE,
  unresolvedHoleVoxels,
} from '../../src/astro-core/milkyway/calibration/resolved-fraction-pure';
import { buildHoleCells, holeLight } from '../../scripts/milkyway-calibration/resolved-light-pure';
import { figurePins } from '../../scripts/doc-figures/figure-pins';
import { linearSrgbFromColourIndex } from '../../src/astro-core/colour/blackbody-lut-pure';
import { fakeBandMaterials } from '../../src/client/milkyway/band-materials-mock';
import { expectSlotsServedBy } from '../../src/client/scene/emitter-material-mock';
import { makeHdrEmitterUniforms } from '../../src/client/hdr/hdr-emitter-uniforms';
import { buildSharedUniforms } from '../../src/client/frame/shared-uniforms';
import { buildSharedUniformNodes } from '../../src/client/webgpu/tsl/shared-uniform-nodes';
import { makeTslBandMaterials } from '../../src/client/webgpu/milkyway/tsl-band-materials';
import {
  DEFAULT_INSTRUMENT,
  extendedThresholdSbFor,
  instrumentLimitMag,
  DEFAULT_SUMMATION_ARCSEC2,
} from '../../src/astro-core/instruments';
import {
  SB_ZERO_POINT,
  extendedThresholdSbFromSolidAngle,
  lumaNormalisedTint,
  pixelSolidAngleArcsec2,
  surfaceBrightnessLuminance,
} from '../../src/astro-core/emission/emission-pure';
import { BASE_EPOCH_EXPOSURE } from '../../src/client/hdr/exposure/exposure-epoch';
import { L_ADAPT } from '../../src/client/hdr/exposure/scene-adaptation-pure';
import { angularToPx } from '../../src/client/camera/controls/star-geometry';
import { FOV_MAX_DEG, FOV_MIN_DEG } from '../../src/client/camera/timing';
import {
  L_THRESH,
  type Rgb,
  displayLevel as displayTransfer,
  relativeLuminance,
  tonemapWhitePoint,
} from '../../src/astro-core/tonemap/tonemap-pure';

const figures = figurePins(fileURLToPath(new URL('./milkyway-sightlines-expected.json', import.meta.url)));
afterAll(() => figures.write());
const pin = figures.pin;

function build() {
  const materials = fakeBandMaterials();
  const layer = new MilkyWay(materials);
  return { layer, specs: materials.specs, surfaces: materials.surfaces };
}

describe('MilkyWay component specs', () => {
  it('exposes glowMagOffset as the only photometric knob left', () => {
    const { layer } = build();
    const v = layer.getValues();
    expect(v.glowMagOffset).toBe(SB_ZERO_POINT);
    expect(v).not.toHaveProperty('brightness');
  });

  // A spec that dropped the term would delete it silently — no compile
  // error, no visible change from Sol, and the external edge-on view
  // quietly loses its halo.
  it('states the thick-disc term for both components', () => {
    const { specs } = build();
    expect(specs).toHaveLength(2);
    for (const spec of specs) {
      expect(spec.discThickScaleHeightPc).toBe(DISC_THICK_SCALE_HEIGHT_PC);
      expect(spec.discThickFraction).toBe(DISC_THICK_DENSITY_FRACTION);
    }
  });

  it('states the luma-normalised tint, not the authored palette', () => {
    const [disc, bulge] = build().specs.map((s) => s.tint);
    expect([disc.r, disc.g, disc.b]).toEqual([...DISC_TINT_RGB]);
    expect([bulge.r, bulge.g, bulge.b]).toEqual([...BULGE_TINT_RGB]);
  });

  // The colour picker round-trips the authored hue; feeding the normalised
  // tint back into it would drift the palette a channel at a time.
  it('reports the authored palette to the tuning panel', () => {
    const { layer } = build();
    const v = layer.getValues();
    expect([v.discColor.r, v.discColor.g, v.discColor.b]).toEqual([...DISC_COLOR_RGB]);
    layer.setDiscColor(0.2, 0.4, 0.8);
    expect(layer.getValues().discColor).toEqual({ r: 0.2, g: 0.4, b: 0.8 });
  });

  it('writes only per-component slots the shipped factory serves', () => {
    const { layer, specs, surfaces } = build();
    layer.setDiscDensity(2);
    layer.setBulgeDensity(3);
    layer.setDiscColor(0.2, 0.4, 0.8);
    layer.setBulgeColor(0.1, 0.9, 0.3);
    const real = makeTslBandMaterials({
      nodes: buildSharedUniformNodes(buildSharedUniforms({
        pixelRatio: 1, fovYRad: 0.75, viewportW: 800, viewportH: 600,
        hdr: makeHdrEmitterUniforms(),
      })).nodes,
      registerMrtLayer: () => () => {},
    });
    surfaces.forEach((surface, i) => {
      expectSlotsServedBy(surface.touchedSlots, real.component(specs[i]));
    });
  });
});

// Population tints carry hue, never flux: the shader multiplies the scalar
// surface-brightness gain by the tint per channel, so a tint whose relative
// luminance isn't 1 rescales its own component's emission.
describe('MilkyWay population tints', () => {
  it('holds both component tints at unit relative luminance', () => {
    expect(relativeLuminance(DISC_TINT_RGB)).toBeCloseTo(1, 12);
    expect(relativeLuminance(BULGE_TINT_RGB)).toBeCloseTo(1, 12);
  });

  // Peak-normalised chromaticities, so each authored triplet carries its
  // own luminance and neither is 1: unnormalised, the pair would move the
  // flux split by their DIFFERENCE, which is the figure pinned here. The
  // eyeballed palette this replaced carried 0.390 mag of it (/src/astro-core/milkyway/column/README.md#population-tints-carry-hue-never-flux).
  // The bulge's own 0.2277 is the shared population
  // constant's, pinned in ../../src/astro-core/emission/population-colour-pure.test.ts.
  it('pins what the authored palette would cost unnormalised', () => {
    const lost = (rgb: Rgb) => -2.5 * Math.log10(relativeLuminance(rgb));
    expect(lost(DISC_COLOR_RGB)).toBeCloseTo(0.137, 4);
    expect(lost(BULGE_COLOR_RGB) - lost(DISC_COLOR_RGB)).toBeCloseTo(0.0907, 4);
  });

  // The palette is a pair of colour indices through the star field's own
  // Ballesteros 2012 (/data/papers/index.md#ballesteros2012) → Planck → CIE path,
  // so the bulge must read WARMER: same red channel at the gamut peak, less
  // blue.
  it('orders the two hues by their colour indices', () => {
    expect(BULGE_COLOUR_INDEX_BV).toBeGreaterThan(DISC_COLOUR_INDEX_BV);
    expect(BULGE_COLOR_RGB[0]).toBe(1);
    expect(DISC_COLOR_RGB[0]).toBe(1);
    expect(BULGE_COLOR_RGB[2]).toBeLessThan(DISC_COLOR_RGB[2]);
    expect(BULGE_COLOR_RGB).toEqual(
      linearSrgbFromColourIndex(BULGE_COLOUR_INDEX_BV),
    );
    expect(DISC_COLOR_RGB).toEqual(
      linearSrgbFromColourIndex(DISC_COLOUR_INDEX_BV),
    );
  });

  // Where "hue never moves flux" stops being true. The tint is
  // luma-normalised at EMISSION, but REDDENING_RGB attenuates per channel
  // inside the same march, so a redder component transmits more of its own
  // light through the same dust: an extincted sightline is chromaticity-
  // dependent even though every dust-free one is not. Both halves are the
  // assertion — the dust-free march has to be bit-identical under any hue,
  // and the extincted one has to move, or the coupling has been broken.
  it('separates hue from flux only where there is no dust', () => {
    const dir = galacticDirection(0, 0);
    const retinted = (bv: number): MilkywayComponent => ({
      ...DISC_COMPONENT,
      colorRgb: lumaNormalisedTint(linearSrgbFromColourIndex(bv)),
    });
    const shipped = retinted(DISC_COLOUR_INDEX_BV);
    const bluer = retinted(DISC_COLOUR_INDEX_BV - 0.3);
    const column = (c: MilkywayComponent, dustEnabled: boolean) =>
      relativeLuminance(
        componentColumnRgb(c, SOL_GALACTOCENTRIC_PC, dir, { dustEnabled }),
      );

    expect(column(bluer, false) / column(shipped, false)).toBeCloseTo(1, 12);
    expect(column(bluer, true)).toBeLessThan(column(shipped, true));
    expect(
      -2.5 * Math.log10(column(bluer, true) / column(shipped, true)),
    ).toBeCloseTo(0.017370, 4);
  });

  it('keeps a colour-picker edit off the flux', () => {
    const { layer, surfaces } = build();
    layer.setBulgeColor(0.1, 0.9, 0.3);
    const c = surfaces[1].uniforms.uColor.value as THREE.Color;
    expect(relativeLuminance([c.r, c.g, c.b])).toBeCloseTo(1, 12);
  });
});

// Bland-Hawthorn 2016 (/data/papers/index.md#blandhawthorn2016)
// Sect. 5.1. The thick disc is for the EXTERNAL edge-on view — from Sol it is
// a small correction, and it is emphatically not a fix for a high-latitude
// deficit (/src/astro-core/milkyway/column/README.md#density-profiles).
describe('MilkyWay vertical profile', () => {
  it('pins the thin/thick split against BHG16 Sect. 5.1', () => {
    expect(DISC_SCALE_HEIGHT_PC).toBe(300);
    expect(DISC_THICK_SCALE_HEIGHT_PC).toBe(900);
    expect(DISC_THICK_DENSITY_FRACTION).toBe(0.04);
    expect(discVerticalProfile(0)).toBeCloseTo(1.04, 12);
  });

  // The disagreement itself is the assertion, not the arithmetic that
  // produces it: sharing a radial scale length puts the thick/thin
  // LUMINOSITY ratio at 0.12, and Mosenkov 2021
  // (/data/papers/index.md#mosenkov2021) measure
  // 0.71 ± 0.45 at 3.4 µm — outside their interval on the low side, where
  // their thick disc is radially longer as well. Stated rather than tuned
  // (/src/astro-core/milkyway/column/README.md#density-profiles), so a future session that "fixes" the
  // ratio into their band fails here and has to argue with the README.
  it('sits below Mosenkov 2021 on the thick/thin luminosity ratio', () => {
    const ratio =
      (DISC_THICK_DENSITY_FRACTION * DISC_THICK_SCALE_HEIGHT_PC) /
      DISC_SCALE_HEIGHT_PC;
    expect(ratio).toBeCloseTo(0.12, 12);
    expect(ratio).toBeLessThan(0.71 - 0.45);
  });

  // The envelope is two thick scale heights, the same rule 600 pc followed
  // against the thin one. Pinned as the magnitude it clips off the vertical
  // column, because that is what a reader wants when asking whether the
  // envelope is tight enough — and it is 8x better than the 0.158 mag the
  // 600 pc envelope cost.
  it('clips a stated fraction of the vertical column at the envelope', () => {
    expect(DISC_HALF_THICKNESS_PC).toBe(2 * DISC_THICK_SCALE_HEIGHT_PC);
    const column = (limitPc: number) =>
      DISC_SCALE_HEIGHT_PC * (1 - Math.exp(-limitPc / DISC_SCALE_HEIGHT_PC)) +
      DISC_THICK_DENSITY_FRACTION *
        DISC_THICK_SCALE_HEIGHT_PC *
        (1 - Math.exp(-limitPc / DISC_THICK_SCALE_HEIGHT_PC));
    const loss =
      -2.5 * Math.log10(column(DISC_HALF_THICKNESS_PC) / column(Infinity));
    expect(loss).toBeCloseTo(0.0183, 4);
  });
});

// The emissivity is solved against the Galaxy's integrated luminosity, so
// the solve itself has no tolerance — it either reproduces the published
// pair or it does not. What DOES have a tolerance is every check the solve
// is not anchored on, and those disagreements are the deliverable
// (/src/astro-core/milkyway/calibration/README.md).
describe('MilkyWay luminosity solve', () => {
  const totalFlux =
    DISC_DENSITY0 * DISC_VOLUME_INTEGRAL + BULGE_DENSITY0 * BULGE_VOLUME_INTEGRAL;
  const modelAbsMagV =
    -2.5 * Math.log10(totalFlux / ABSOLUTE_MAGNITUDE_DISTANCE_PC ** 2);

  it('integrates both proxy volumes back to the published M_V and B/T', () => {
    expect(GALAXY_TOTAL_ABSMAG_V).toBe(-21.37);
    expect(modelAbsMagV).toBeCloseTo(GALAXY_TOTAL_ABSMAG_V, 12);
    expect((BULGE_DENSITY0 * BULGE_VOLUME_INTEGRAL) / totalFlux).toBeCloseTo(
      BULGE_TO_TOTAL_LIGHT_V,
      12,
    );
  });

  // The envelope clips real light and ρ₀ makes it up, so a tighter envelope
  // BRIGHTENS what is left rather than losing it. Pinned because that is
  // the one way the truncation can bite: it is silent in the total and
  // visible only in the profile it redistributes.
  //
  // Measured against ALL SPACE, whose closed form is exact — not against a
  // vertically-loosened ellipsoid, which is what the envelope is clipping
  // relative to only if you pick its radius, and which reports 0.031 for a
  // clip that is really 0.076. The radial direction dominates and cannot
  // be separated out: the envelope is one ellipsoid, and at 15 kpc against
  // a 3 kpc scale length it still cuts exp(−(15000 − R₀)/3000) = 0.10 of
  // the midplane emissivity at the rim.
  it('compensates the disc envelope truncation into ρ₀', () => {
    const allSpace =
      2 * Math.PI *
      Math.exp(R0_PC / DISC_SCALE_LENGTH_PC) *
      DISC_SCALE_LENGTH_PC ** 2 *
      2 *
      (DISC_SCALE_HEIGHT_PC +
        DISC_THICK_DENSITY_FRACTION * DISC_THICK_SCALE_HEIGHT_PC);
    expect(-2.5 * Math.log10(DISC_VOLUME_INTEGRAL / allSpace)).toBeCloseTo(
      0.0757,
      4,
    );
  });

  // Check 1, the sightline the model used to be anchored ON. A single
  // sightline cannot constrain a luminosity, and this is by how much the
  // two disagree once it stops trying.
  it('states the NGP residual as a check, and by how much it disagrees', () => {
    const dustFree =
      SB_ZERO_POINT -
      2.5 *
        Math.log10(
          sightlineColumn(SOL_GALACTOCENTRIC_PC, galacticDirection(0, 90), {
            dustEnabled: false,
          }),
        );
    pin('ngpResidualOverModel', NGP_DIFFUSE_RESIDUAL_MAG_ARCSEC2 - dustFree);
    pin('ngpDustFreeModel', dustFree);
    pin('ngpResidual', NGP_DIFFUSE_RESIDUAL_MAG_ARCSEC2);
    pin(
      'catalogueShareOfPoleTotalPct',
      (fluxNumber(RESOLVED_CATALOGUE_MAG_ARCSEC2.northGalacticPole) /
        fluxNumber(LEINERT_TOTAL_STARLIGHT_MAG_ARCSEC2.northGalacticPole)) * 100,
    );
  });

  // Check 2, the sightline the ORIGINAL anchor used. Compared against
  // Leinert 1998's (/data/papers/index.md#leinert1998) total rather than a
  // residual: the catalogue row toward the centre is de-extincted and so not
  // commensurable there (calibration/diffuse-reference.ts), and it would
  // only widen the gap.
  // Same species of disagreement as the pole, which is what says it is a
  // scale difference between two published sources and not a shape error.
  it('states the Galactic-centre sightline against Leinert’s total', () => {
    pin('gcUnderLeinertTotal', LEINERT_TOTAL_STARLIGHT_MAG_ARCSEC2.galacticCentre - GC_SIGHTLINE_MAG_ARCSEC2);
  });

  // /src/astro-core/milkyway/calibration/README.md#the-resolution-hole--the-band-marches-the-model-minus-the-drawn-stars
  it('adds the band and the catalogue at the pole without the double count', () => {
    const catalogue = fluxNumber(RESOLVED_CATALOGUE_MAG_ARCSEC2.northGalacticPole);
    const sky = -2.5 * Math.log10(fluxNumber(sbAt(0, 90)) + catalogue);
    const bandWithoutHole = sightlineSurfaceBrightness(
      SB_ZERO_POINT,
      SOL_GALACTOCENTRIC_PC,
      galacticDirection(0, 90),
      { resolvedHole: null },
    );
    const doubleCounted = -2.5 * Math.log10(fluxNumber(bandWithoutHole) + catalogue);
    pin('poleBandPlusCatalogue', sky);
    pin('poleBandPlusCatalogueOverTotal', LEINERT_TOTAL_STARLIGHT_MAG_ARCSEC2.northGalacticPole - sky);
    pin('poleIdentityResidual', sky - bandWithoutHole);
    expect(sky - bandWithoutHole).toBeCloseTo(-0.011, 3);
    const dustFree = (hole: { resolvedHole?: null }) => sightlineSurfaceBrightness(
      SB_ZERO_POINT, SOL_GALACTOCENTRIC_PC, galacticDirection(0, 90), { dustEnabled: false, ...hole },
    );
    pin(
      'poleIdentityResidualDustFree',
      -2.5 * Math.log10(fluxNumber(dustFree({})) + catalogue) - dustFree({ resolvedHole: null }),
    );
    pin('poleDoubleCountedOverTotal', LEINERT_TOTAL_STARLIGHT_MAG_ARCSEC2.northGalacticPole - doubleCounted);
    pin('poleDoubleCount', sky - doubleCounted);
  });

  // The cross-layer symptom the epic opened on: the Galaxy seen from M31
  // has to be at least as bright as M31 seen from here, and under the
  // sightline anchor it was 1.11 mag fainter. M31's own photometry is read
  // from the build's source of truth so a catalogue edit moves this pin
  // rather than silently invalidating it. Re-run with the hole's share of
  // the band's light taken out.
  it('orders the Galaxy from M31 against M31 from Sol', () => {
    const row = LG_OVERRIDES.read().find((o) => o.name === 'M31');
    if (row?.distanceKpc === undefined || row.mV === undefined) {
      throw new Error('M31 row in overrides.tsv is missing distance or m_V');
    }
    const m31DistancePc = row.distanceKpc * 1000;
    const m31ApparentV = row.mV;
    pin('m31FromSol', m31ApparentV);

    const galaxyFromM31 =
      modelAbsMagV +
      5 * Math.log10(m31DistancePc / ABSOLUTE_MAGNITUDE_DISTANCE_PC);
    pin('galaxyFromM31', galaxyFromM31);
    expect(galaxyFromM31).toBeLessThan(m31ApparentV);
    expect(m31ApparentV - galaxyFromM31).toBeCloseTo(0.361, 3);

    const cells = buildHoleCells(
      { x: new Float32Array(0), y: new Float32Array(0), z: new Float32Array(0), absmag: new Float32Array(0), flags: new Uint8Array(0), count: 0 },
      [1, 0, 0, 0, 1, 0, 0, 0, 1],
    );
    const shareOf = (some: typeof cells) =>
      some.reduce((s, c) => s + holeLight(c, SHIPPED_RESOLVED_HOLE), 0) /
      some.reduce((s, c) => s + c.model, 0);
    const holeShare = shareOf(cells);
    pin('holeShareOfModelPct', holeShare * 100);
    pin('holeShareWithin200PcPct', shareOf(cells.filter((c) => c.outerPc < 205)) * 100);
    const bandFromM31 = galaxyFromM31 - 2.5 * Math.log10(1 - holeShare);
    expect(bandFromM31).toBeCloseTo(3.083, 3);
    pin('holeDimsBandFromM31', bandFromM31 - galaxyFromM31);
    expect(bandFromM31).toBeLessThan(m31ApparentV);
  });

  // The split conserves the total, so the pin above cannot see it at all —
  // and the Sol sightlines barely can either, because the bulge sits behind
  // 4.6 τ_V from here. Where a mass-for-light substitution actually shows
  // is the face-on external view, which is the one the camera can reach
  // (/AGENTS.md#camera-anywhere-any-epoch--a-mental-model-rule): it is the bulge/disc contrast
  // that makes the model read as an Sbc rather than an S0.
  //
  // Edge-on is pinned alongside as the opposite extreme: the bulge sits
  // behind the full midplane dust column and contributes essentially
  // nothing, which is what a real edge-on spiral looks like in V and is why
  // face-on is the only external geometry that constrains the split.
  it('pins the bulge/disc contrast the external view actually shows', () => {
    const centrePixelBulgeShare = (originPc: Vec3) => {
      const scale = Math.hypot(...originPc);
      const toCentre: Vec3 = [
        -originPc[0] / scale,
        -originPc[1] / scale,
        -originPc[2] / scale,
      ];
      return componentLuminanceShare(BULGE_COMPONENT, originPc, toCentre);
    };

    pin('faceOnCentreBulgePct', centrePixelBulgeShare([0, 0, 100_000]) * 100);
    expect(centrePixelBulgeShare([-100_000, 0, 0])).toBeCloseTo(5.6484e-5, 8);

    // The integrated ratio the density0 split sets, which the face-on
    // number above is the marched consequence of. Under the mass B/T it
    // was 0.176 and the face-on centre pixel read 0.480 bulge.
    pin('bulgeToDiscLight', (BULGE_DENSITY0 * BULGE_VOLUME_INTEGRAL) / (DISC_DENSITY0 * DISC_VOLUME_INTEGRAL));
  });

  it('pins how little of the Sol sightlines the bulge carries', () => {
    const share = (bDeg: number) =>
      componentLuminanceShare(BULGE_COMPONENT, SOL_GALACTOCENTRIC_PC, galacticDirection(0, bDeg));
    pin('bulgeShareGcColumnPct', share(0) * 100);
    pin('bulgeShareB5ColumnPct', share(5) * 100);
  });
});

// The pre-SFD polar reddening Schlegel 1998 (/data/papers/index.md#schlegel1998)
// Sect. 7.3 reviews, E(B−V) ≈ 0.02–0.05 → A_V ≈ 0.06–0.15 at R_V 3.1; their own
// map reads A_V ≈ 0.05 at the poles. The reviewed figure is an interval, so
// containment is the assertion; the model's own number is pinned alongside it.
const REVIEWED_POLAR_AV_MIN = 0.06;
const REVIEWED_POLAR_AV_MAX = 0.15;

/** Reference viewport for every figure that still depends on plate scale
 *  — the statistic, and the pixel-solid-angle level the display path used
 *  to run on. */
const REFERENCE_OMEGA_PX = pixelSolidAngleArcsec2(
  angularToPx(900, (50 * Math.PI) / 180),
);

const displayLevel = (l: number) => displayTransfer(l, tonemapWhitePoint());

/** Display level a sightline reaches at the base epoch. The rod summation
 *  solid angle, not the pixel's, so this carries no viewport. */
function bandDisplayLevel(magArcsec2: number): number {
  return displayLevel(
    surfaceBrightnessLuminance(
      BASE_EPOCH_EXPOSURE,
      magArcsec2,
      DEFAULT_SUMMATION_ARCSEC2,
    ),
  );
}

const sbAt = (lDeg: number, bDeg: number) =>
  sightlineSurfaceBrightness(
    SB_ZERO_POINT,
    SOL_GALACTOCENTRIC_PC,
    galacticDirection(lDeg, bDeg),
  );

describe('MilkyWay analytical dust', () => {
  // Marched through the profile rather than re-arranged out of the
  // normalisation, so a change to the radial term, the A_V-per-density
  // wiring or a re-introduced 0.45 multiplier all show up here.
  // The plane rate is this project's, not from Schlegel 1998
  // (/data/papers/index.md#schlegel1998).
  it('marches the stated plane rate at (R₀, z = 0)', () => {
    const magPerPc =
      dustTauVPerPc(R0_PC, 0, DEFAULT_EXTINCTION_STRENGTH) * MAG_PER_TAU;
    expect(magPerPc * 1000).toBeCloseTo(LOCAL_DUST_RATE_MAG_PER_KPC, 9);
    expect(LOCAL_DUST_RATE_MAG_PER_KPC).toBe(1.0);
  });

  // The second constraint the 1.0 mag/kpc rate has to satisfy, and the one
  // the scale height controls: integrate the slab straight up from Sol and
  // the perpendicular column has to land in the pre-SFD polar range Schlegel 1998
  // (/data/papers/index.md#schlegel1998) reviews. Marched, so
  // moving ANALYTICAL_DUST_SCALE_HEIGHT_PC fails it — which is the whole
  // reason the two constraints are described as independent.
  it('lands the polar column inside the pre-SFD polar range SFD review', () => {
    const tau = foregroundDustTauRgb(
      SOL_GALACTOCENTRIC_PC,
      galacticDirection(0, 90),
      20_000,
      DEFAULT_EXTINCTION_STRENGTH,
      4096,
    );
    const av = tau[1] * MAG_PER_TAU;
    // 0.125 analytically; the march starts at S_MIN_PC like the shader's
    // does, which drops the first parsec (0.8%).
    expect(av).toBeCloseTo(0.124, 3);
    expect(av).toBeGreaterThan(REVIEWED_POLAR_AV_MIN);
    expect(av).toBeLessThan(REVIEWED_POLAR_AV_MAX);
  });

  // A multiplier of anything but 1 means the shipped extinction disagrees
  // with the anchor above. It shipped at 0.45 for a long time.
  it('keeps the dev multiplier out of the calibration', () => {
    expect(DEFAULT_EXTINCTION_STRENGTH).toBe(1.0);
  });

  // The normalisation divides by this constant, and attachDust overwrites
  // the *uniform* from the loaded manifest while leaving the *norm* derived
  // from the shared constant. Disagree and the shipped rate is silently
  // LOCAL_DUST_RATE_MAG_PER_KPC x (manifest / this), not the stated 1.0.
  it('derives the norm at the A_V rate the shipped dust field carries', () => {
    const manifest = JSON.parse(
      readFileSync(
        fileURLToPath(new URL('../../data/dust/manifest.json', import.meta.url)),
        'utf-8',
      ),
    ) as { avPerDensityPerPc: number };
    expect(AV_PER_EZGR).toBe(manifest.avPerDensityPerPc);
  });
});

describe('MilkyWay surface-brightness calibration', () => {
  // Derived from the raymarch mirror rather than hand-tuned, so these pins
  // are what catch a profile / quadrature change.
  it('derives the GC column and the surface brightness it implies', () => {
    expect(GC_SIGHTLINE_COLUMN).toBeCloseTo(42.798, 3);
    pin('sbGc', GC_SIGHTLINE_MAG_ARCSEC2);
  });

  // The mirror marches the exact voxels, so this is the one place the
  // shipped pins' distance from what the GPU renders is stated.
  it('loses under 5e-4 mag to the grid\u2019s half-float storage', () => {
    const half = (x: number) => THREE.DataUtils.fromHalfFloat(THREE.DataUtils.toHalfFloat(x));
    const quantised = { voxels: Float32Array.from(unresolvedHoleVoxels(), half) };
    let worst = 0;
    for (const [l, b] of [[0, 5], [0, 0], [180, 0], [0, 30], [0, 90], [90, 10], [45, 60]]) {
      const dir = galacticDirection(l, b);
      worst = Math.max(worst, Math.abs(
        sightlineSurfaceBrightness(SB_ZERO_POINT, SOL_GALACTOCENTRIC_PC, dir, { resolvedHole: quantised })
        - sightlineSurfaceBrightness(SB_ZERO_POINT, SOL_GALACTOCENTRIC_PC, dir)));
    }
    pin('halfFloatLossMag', worst);
  });

  it('gives the resolved stars’ share of the column back', () => {
    const whole = sightlineSurfaceBrightness(
      SB_ZERO_POINT,
      SOL_GALACTOCENTRIC_PC,
      galacticDirection(0, 0),
      { resolvedHole: null },
    );
    expect(whole).toBeCloseTo(21.877, 3);
  });

  it('dims each sightline by the share of its column the drawn stars carry', () => {
    for (const [key, l, b] of [['Gc', 0, 0], ['Anticentre', 180, 0], ['B30', 0, 30], ['Ngp', 0, 90], ['B5', 0, 5]] as const) {
      const whole = sightlineSurfaceBrightness(SB_ZERO_POINT, SOL_GALACTOCENTRIC_PC, galacticDirection(l, b), {
        resolvedHole: null,
      });
      pin(`holeDims${key}`, sbAt(l, b) - whole);
    }
  });

  // Dust-free, so each is commensurable with the de-extincted catalogue cap
  // on the same pole (/src/astro-core/milkyway/calibration/README.md#the-resolution-hole--the-band-marches-the-model-minus-the-drawn-stars).
  it('removes about the cap’s own light along each cap’s central ray', () => {
    const removed = (b: number) => {
      const dir = galacticDirection(0, b);
      const whole = sightlineColumn(SOL_GALACTOCENTRIC_PC, dir, { dustEnabled: false, resolvedHole: null });
      const band = sightlineColumn(SOL_GALACTOCENTRIC_PC, dir, { dustEnabled: false });
      return { removed: SB_ZERO_POINT - 2.5 * Math.log10(whole - band), dims: -2.5 * Math.log10(band / whole) };
    };
    pin('holeColumnNgp', removed(90).removed);
    pin('holeColumnGc', removed(0).removed);
    pin('gcDustFreeHoleDims', removed(0).dims);
    pin('capNgp', RESOLVED_CATALOGUE_MAG_ARCSEC2.northGalacticPole);
    pin('holeOverCapNgp', RESOLVED_CATALOGUE_MAG_ARCSEC2.northGalacticPole - removed(90).removed);
    pin('capGc', RESOLVED_CATALOGUE_MAG_ARCSEC2.galacticCentre);
  });

  // The emissivity is solved against a luminosity, not a sightline, so the
  // dust only attenuates. Less than the slab's full 0.125 mag perpendicular
  // column, because the emission originates throughout the slab rather
  // than behind all of it.
  it('attenuates the pole by the slab it sits inside', () => {
    const s = (lDeg: number, bDeg: number) =>
      sightlineSurfaceBrightness(
        SB_ZERO_POINT,
        SOL_GALACTOCENTRIC_PC,
        galacticDirection(lDeg, bDeg),
      );
    const dustFree = sightlineSurfaceBrightness(
      SB_ZERO_POINT,
      SOL_GALACTOCENTRIC_PC,
      galacticDirection(0, 90),
      { dustEnabled: false },
    );
    expect(s(0, 90) - dustFree).toBeCloseTo(0.0998, 4);
    pin('sbAnticentre', s(180, 0));
    expect(s(0, 0)).toBeCloseTo(GC_SIGHTLINE_MAG_ARCSEC2, 6);
  });

  // Counterintuitive and worth holding: b = 0 is DIMMER than b = 5, because
  // the in-plane sightline eats the most dust. The real band has the same
  // shape — the dark rift is dust, not a gap in the stars.
  it('puts the plane minimum on the midplane, not at the pole', () => {
    const s = (bDeg: number) =>
      sightlineSurfaceBrightness(
        SB_ZERO_POINT,
        SOL_GALACTOCENTRIC_PC,
        galacticDirection(0, bDeg),
      );
    expect(s(5)).toBeLessThan(s(0));
    pin('sbB5', s(5));
    expect(s(0)).toBe(GC_SIGHTLINE_MAG_ARCSEC2);
  });

  // The whole point of the rework: extinction attenuates, it does not
  // set the luminosity. Moving the dust must leave the emissivity alone.
  it('holds the emissivity scale independent of the dust', () => {
    const ngp = galacticDirection(0, 90);
    const at = (k: number) =>
      sightlineSurfaceBrightness(SB_ZERO_POINT, SOL_GALACTOCENTRIC_PC, ngp, {
        extinctionStrength: k,
      });
    // ρ₀ is solved over the profile's volume with no extinction term at
    // all, so switching the dust off has to land exactly on the dust-free
    // march rather than merely near it.
    expect(at(0)).toBeCloseTo(
      sightlineSurfaceBrightness(SB_ZERO_POINT, SOL_GALACTOCENTRIC_PC, ngp, {
        dustEnabled: false,
      }),
      12,
    );
    // Quadrupling the dust attenuates the pole and moves nothing else.
    // Pinned rather than bounded: a loose ceiling here would also pass if
    // the emissivity had silently re-coupled and cancelled the change.
    expect(at(4) - at(0)).toBeCloseTo(0.394, 3);
  });

  // The plane-to-pole contrast the retired anchor got wrong by 4 mag.
  it('pins the latitude contrast the dust normalisation sets', () => {
    const s = (lDeg: number, bDeg: number) =>
      sightlineSurfaceBrightness(
        SB_ZERO_POINT,
        SOL_GALACTOCENTRIC_PC,
        galacticDirection(lDeg, bDeg),
      );
    pin('planeToPoleContrast', s(0, 90) - s(0, 0));
    pin('sbB30', s(0, 30));
    pin('sbNgp', s(0, 90));
  });

  it('under-counts the GC column at the shipped step count', () => {
    const column = (steps: number) => sightlineColumn(SOL_GALACTOCENTRIC_PC, galacticDirection(0, 0), { steps });
    pin('gcMarchUnderCountPct', (1 - column(STEPS) / column(4096)) * 100);
  });

  // The whole band, in 8-bit display levels at the base epoch with no EV
  // trim. Pinned as a table because the ORDERING is the acceptance. The
  // faint-end toe is in these figures: sightlines over the extended
  // threshold are untouched, sub-threshold ones roll off, and the pole —
  // over 1.5 mag under — sits on the dither floor because a patch the modelled
  // eye cannot detect must not read plainly visible (/src/astro-core/milkyway/calibration/README.md).
  it('pins the band against a threshold star at the base epoch', () => {
    pin('levelThreshold', displayLevel(L_THRESH) * 255);

    pin('levelB5', bandDisplayLevel(sbAt(0, 5)) * 255);
    pin('levelGc', bandDisplayLevel(GC_SIGHTLINE_MAG_ARCSEC2) * 255);
    pin('levelAnticentre', bandDisplayLevel(sbAt(180, 0)) * 255);
    pin('levelB30', bandDisplayLevel(sbAt(0, 30)) * 255);
    pin('levelNgp', bandDisplayLevel(sbAt(0, 90)) * 255);
  });

  // How far under threshold each sightline sits, which is the photometric
  // statement the display levels above cannot make: they are tone-mapped and
  // sRGB-encoded, so a RATIO of them is not a magnitude and reads ~0.5 mag
  // shy of the real gap. Against S_lim it is a plain subtraction — no
  // operator, no encode, no viewport — and it is the column a future session
  // wants when asking whether a sightline should be visible at all.
  it('pins each sightline as a magnitude gap against the extended threshold', () => {
    const sLim = extendedThresholdSbFor(DEFAULT_INSTRUMENT);
    expect(sLim).toBe(22);

    pin('gapB5', sbAt(0, 5) - sLim);
    pin('gapGc', GC_SIGHTLINE_MAG_ARCSEC2 - sLim);
    pin('gapAnticentre', sbAt(180, 0) - sLim);
    pin('gapB30', sbAt(0, 30) - sLim);
    pin('gapNgp', sbAt(0, 90) - sLim);

    // Negative is OVER threshold. Nothing pins the band to it any more —
    // the solve is against a luminosity, and where the plane lands against
    // the eye's detection limit is now an outcome. A threshold star and a
    // threshold surface brightness are still the same display level by
    // construction (emission-pure.test.ts), which is what makes the column
    // above readable at all.
    expect(bandDisplayLevel(sLim)).toBeCloseTo(displayLevel(L_THRESH), 12);
  });

  // Rod summation is fixed in ANGLE, so narrowing the field cannot lose the
  // band: the display path takes no plate scale at all, which is why
  // `bandDisplayLevel` above has no viewport argument. What still dims
  // quadratically is the STATISTIC, and that is what keeps the concession
  // out of the adaptation cut.
  it('dims the statistic quadratically with FOV, not the display', () => {
    const zoomedPx = pixelSolidAngleArcsec2(angularToPx(900, (5 * Math.PI) / 180));
    const physical = (omega: number) =>
      surfaceBrightnessLuminance(BASE_EPOCH_EXPOSURE, SB_ZERO_POINT, omega);
    expect(physical(REFERENCE_OMEGA_PX) / physical(zoomedPx)).toBeCloseTo(100, 6);
    expect(physical(REFERENCE_OMEGA_PX)).toBeLessThan(
      physical(DEFAULT_SUMMATION_ARCSEC2),
    );
  });

  // Keeping the concession off attachment 1 is only safe if what the band
  // does write cannot provoke an adaptation cut. It cannot, twice over: a
  // diffuse column writes no lit-surface mask, so it can never reach the
  // resolved-surface pin, and its own level sits 3.8 stops under the
  // perception branch's anchor. The margin is measured on the Ω_px value the
  // statistic actually carries, not on the 12x-larger level the band
  // displays at (../../src/client/hdr/attachments/README.md#the-unit).
  it('writes a statistic the adaptation cut cannot act on', () => {
    const statisticL = surfaceBrightnessLuminance(
      BASE_EPOCH_EXPOSURE,
      sbAt(0, 5),
      REFERENCE_OMEGA_PX,
    );
    expect(statisticL).toBeCloseTo(4.5058e-3, 6);
    expect(Math.log2(L_ADAPT / statisticL)).toBeCloseTo(3.8, 1);
  });

  // The footprint softening exists for the Local Group's Sérsic cusp and for
  // the band seen from outside; from Sol it must be inert, because the table
  // above is the shipped look. The camera sits INSIDE the disc, so the
  // footprint is metres over the near half of the march and a few parsecs at
  // the far rim — against a 300 pc scale height and a 3 kpc scale length.
  // The worst residual stays under half a row's 0.01 quoting step.
  it('leaves every Sol sightline where it was, at both FOV extremes', () => {
    let worst = 0;
    for (const fovDeg of [FOV_MIN_DEG, FOV_MAX_DEG]) {
      const omegaPxArcsec2 = pixelSolidAngleArcsec2(
        angularToPx(900, (fovDeg * Math.PI) / 180),
      );
      for (const [lDeg, bDeg] of [[0, 5], [0, 0], [180, 0], [0, 30], [0, 90]]) {
        const softened = sightlineSurfaceBrightness(
          SB_ZERO_POINT,
          SOL_GALACTOCENTRIC_PC,
          galacticDirection(lDeg, bDeg),
          { omegaPxArcsec2 },
        );
        worst = Math.max(worst, Math.abs(softened - sbAt(lDeg, bDeg)));
      }
    }
    // Pinned rather than bounded: the figure the READMEs quote is this one,
    // and a two-place tolerance would have let 0.005 through.
    pin('footprintWorstMag', worst);
  });

  // What the concession is worth at the reference viewport, stated as the
  // magnitude offset between the two thresholds. It grows as the FOV
  // narrows, because the pixel shrinks and the summation patch does not.
  it('pins the extended-source lift at the reference viewport', () => {
    expect(2.5 * Math.log10(DEFAULT_SUMMATION_ARCSEC2 / REFERENCE_OMEGA_PX))
      .toBeCloseTo(2.695, 3);
    expect(
      extendedThresholdSbFromSolidAngle(
        DEFAULT_SUMMATION_ARCSEC2,
        instrumentLimitMag(DEFAULT_INSTRUMENT),
      ),
    ).toBeCloseTo(22, 9);
  });
});

// The fan is 976 marched sightlines on the frame thread, so a band the
// declutter floor has already dropped must refuse above it: the layer draws
// nothing, its light is out of `L̄`, and no verdict it could reach would
// change the frame. The `mwBand` frame-cost lever is the other consumer —
// it drives exactly this flag, and an A/B that pays the march on both sides
// prices nothing.
describe('the brightness verdict refuses above the fan while the band is off', () => {
  function asksFor(enabled: boolean): number {
    const { layer } = build();
    let asked = 0;
    layer.peakSurfaceBrightnessBound = () => { asked += 1; return 20.69; };
    layer.setEnabled(enabled);
    const verdict = layer.contributionSkip(
      makeFrameExposure(), new THREE.Vector3(), false);
    if (!enabled) expect(verdict).toBeNull();
    layer.dispose();
    return asked;
  }

  it('never asks for the bound with the band switched off', () => {
    expect(asksFor(false)).toBe(0);
  });

  it('still asks for it when the band is on, so the refusal is what saves it', () => {
    expect(asksFor(true)).toBe(1);
  });
});

describe('isDrawn is the whole conjunction, not the user toggle', () => {
  const drawnWith = (
    terms: { enabled?: boolean; contributing?: boolean; isobar?: boolean },
    check?: (layer: MilkyWay) => void,
  ) => {
    const { layer } = build();
    layer.setEnabled(terms.enabled ?? true);
    layer.setContributing(terms.contributing ?? true);
    layer.setIsobar(terms.isobar ?? false);
    const drawn = layer.isDrawn();
    check?.(layer);
    layer.dispose();
    return drawn;
  };

  it('draws with every term set', () => {
    expect(drawnWith({})).toBe(true);
  });

  // The brightness skip leaves the band enabled and not drawing — the state
  // the `mwBand` lever must find absent rather than price as a zero row.
  it('does not draw while the contribution gate has skipped it', () => {
    expect(drawnWith({ contributing: false })).toBe(false);
  });

  it('does not draw while the band is switched off', () => {
    expect(drawnWith({ enabled: false })).toBe(false);
  });

  // Chart mode hides the two meshes and leaves the group enabled, so that the
  // isobar treatment has somewhere to draw (/src/client/milkyway/README.md#chart-mode--warp).
  // The band is the one layer of the three whose chart gate is therefore NOT
  // behind `group.visible`, and reading the group alone would price it.
  it('does not draw in chart mode, where the group stays visible', () => {
    expect(drawnWith({ isobar: true }, (layer) => {
      expect(layer.group.visible, 'the group carries the isobar treatment').toBe(true);
    })).toBe(false);
  });
});

describe('the figures the calibration docs quote', () => {
  it('pins every figure the snapshot carries', () => {
    expect(figures.unpinned()).toEqual([]);
  });
});
