import { describe, it, expect } from 'vitest';
import type { Stage6Offset } from './placement/anchor-offset-pure';
import { polarToTangent, tangentToPolar } from '../../../src/astro-core/equatorial-basis';
import { foldStageLines, stageLineageLine } from '../lineage/lineage-row-pure';
import {
  decisionRows, familyTotal, PROMOTION_CODES, promotionDecision, ownMotionRows, rewriteRows, stillMemberRow, type PromotionCounts,
} from './promotion-lineage/promotion-lineage-pure';
import {
  imputeCompanionAbsmag, companionCi, promoteCompanions, SECONDARY_ROW, type CompanionAbsmag, type PromotionInputs, statesOwnV,
} from './companion-promotion';
import { parseMultiplesTsv, type MultiplesTsvRow } from './multiples-row';
import { adjustMinted, recuratedRecords, type LitBrightness } from './promotion-outcome';
import {
  ANCHOR_DIM_MAX_FIT_RESIDUAL_MAG, componentDepth, GAIA_BLEND_MAX_SEP_ARCSEC, PRINTED_BLEND_MAX_SEP_ARCSEC,
} from './post-passes/anchor-dim';
import { emptyRefusalIndex, refusalIndex } from './identity/refusal-index';
import type { DeferredIdentity } from '../parse/stars-parse';
import { projectFromSepPa } from './placement/placement';
import {
  FLAG_BINARY_COMPANION_ONLY,
  FLAG_BINARY_COMPANION_SYNTHETIC,
  FLAG_NO_LIGHT,
  SOLAR_BV_FALLBACK,
} from '../../../src/catalog-format/record/catalog-pure';
import {
  SPECTRAL_UNKNOWN,
  classifyFromSimbad,
} from '../../../src/catalog-format/spectral/spectral-classify';
import { CONSTELLATIONS, createConstellationAssignment, iauEdgeRecords } from '../parse/constellations/constellations';
import { STELLARIUM } from '../parse/constellations/stellarium-source';
import { avSolToStar, type DustGrid } from '../distance/dust/dust-deextinction-pure';
import { R_V } from '../../../src/astro-core/extinction/dust-raymarch-pure';
import type { NamedStar, Star } from '../parse/stars-parse';
import { makeStar as makeStarWithDefaults, moving } from '../parse/star-fixture';
import { NO_DESIGNATION_CON } from '../classic-ids/designation-constellation/designation-constellation-pure';
import { multiplesRow, tracedTogether, type MultiplesRowOverrides } from './multiples-fixture';
import { inheritedFrom, OWN } from '../../binaries/multiples-record-pure';
import { MULTIPLES_HEADER, multiplesLine } from '../../binaries/multiples-tsv-fixture';
import { calibratedGaiaRow } from '../sources/gaia-astrometry-fixture';
import { AU_PER_PC, J2000_JD } from '../../../src/astro-core/astronomy-constants';
import { evaluateOrbitSeparationAU } from '../../../src/astro-core/binary-orbit-pure';
import { enterPhase } from '../record/record-phase';

const ESCAPE_ROW = { ...SECONDARY_ROW, anchorDmagApplies: false } as const;

const litAbsmag = (r: CompanionAbsmag | null): number | undefined => (r === null || r.source === 'no_light' ? undefined : r.absmag);

/** promoteCompanions plus its lineage folded per code, as the build folds it. */
function promote(rows: MultiplesTsvRow[], stars: readonly Star[], inputs: PromotionInputs) {
  const result = promoteCompanions(tracedTogether(rows), enterPhase('named', stars), inputs);
  const lines = [
    ...result.rows.flatMap((r) => decisionRows(promotionDecision(r, () => 'i259:0'))),
    ...[...result.rewrites].flatMap(([star, rewrite]) => rewriteRows(star.originKey, rewrite, () => 'i259:0')),
    ...[...result.motions.own].flatMap(([star, cited]) => ownMotionRows(star, cited)),
    ...result.motions.still.map(stillMemberRow),
  ].map((row) => stageLineageLine(PROMOTION_CODES, row));
  return { ...result, codes: foldStageLines(PROMOTION_CODES, lines) };
}

// The real IAU decomposition, not a stub: the fixtures below carry real
// coordinates, so a positional assertion (Sirius B in Canis Major) is a
// genuine check rather than an echo of what the test injected.
const CON_ASSIGNMENT = createConstellationAssignment(iauEdgeRecords(STELLARIUM.read()));

const TRANSPARENT_DUST: DustGrid = {
  gridSize: 1, boundsHalfPc: 1, densityMin: 0, logRatio: 0,
  avPerDensityPc: 0, voxelSizePc: 1, data: new Uint8Array(1),
};

function inputs(overrides: Partial<PromotionInputs> = {}): PromotionInputs {
  return {
    conAssignment: CON_ASSIGNMENT,
    dustGrid: TRANSPARENT_DUST,
    refusals: emptyRefusalIndex(),
    gaiaAstrometry: new Map(),
    ownMotion: () => null,
    synthGaiaBridges: new Map(),
    deferred: new Map(),
    ...overrides,
  };
}

const reached = (sepArcsec: number, paDeg: number): Stage6Offset =>
  ({ kind: 'offset', offset: polarToTangent(sepArcsec, paDeg) });

function makeStar(overrides: Partial<Star> = {}): Star {
  return makeStarWithDefaults({
    absmag: 5.0, ci: 0.65, spectral: { kind: 'mk', letter: 4, subclass: null, lumClass: 2 }, ...overrides,
  });
}


const apartAu = (a: NamedStar, b: NamedStar): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * AU_PER_PC;

/** Complete Tier-1 element set — a renderable orbit. */
const ORBIT_ELEMENTS = {
  pDays: 680.168, tJd: 2446927.22, e: 0.227, aAU: 2.576,
  iRad: 1.46, omegaRad: 5.41, q: 0.5,
} as const;

describe('parseMultiplesTsv', () => {
  const tsv = (cells: Parameters<typeof multiplesLine>[0]): string => `${MULTIPLES_HEADER}\n${multiplesLine(cells)}\n`;

  it('parses a row and its Stage 6 anchor offset', () => {
    const [r] = parseMultiplesTsv(tsv({
      system_id: 'WDS-X-AB', comp: 'A', hip: '12345', gaia_source_id: '1234567890123456',
      x_pc: '1.0', absmag: '5.50', spect: 'G2V', photometry_via: 'printed_hip', orbit_role: 'primary',
      sep_arcsec: '7.123', pa_deg: '265.45', dmag: '0.85',
      anchor_sep_arcsec: '3.500', anchor_pa_deg: '114.00', anchor_comp: 'Aa', mag_pri: '1.25', mag_sec: '1.55',
    }));
    expect(r).toMatchObject({
      systemId: 'WDS-X-AB', comp: 'A', hip: 12345, gaiaSourceId: '1234567890123456', x_pc: 1.0,
      absmag: 5.5, spect: 'G2V', photometryVia: 'printed_hip', orbitRole: 'primary',
      sepArcsec: 7.123, paDeg: 265.45, dmag: 0.85, anchorComp: 'Aa', magPri: 1.25, magSec: 1.55,
    });
    expect(r.anchorOffset).toEqual({ kind: 'offset', offset: polarToTangent(3.5, 114.0) });
    expect(r).not.toHaveProperty('anchorSepArcsec');
  });

  it('treats blank cells as null', () => {
    const [r] = parseMultiplesTsv(tsv({ system_id: 'WDS-X-AB', comp: 'B' }));
    expect([r.hip, r.gaiaSourceId, r.x_pc, r.absmag, r.dmag, r.anchorComp]).toEqual([null, null, null, null, null, null]);
  });
});

describe('projectFromSepPa', () => {
  it('places the companion at the primary plus tangent-plane offset', () => {
    // Primary at 100 pc due RA=0, Dec=0 → xyz = (100, 0, 0).
    // sep=3600″ = 1° at 100 pc → 1.745 pc tangent offset.
    // PA=0 → due north (along +Z).
    const p = projectFromSepPa(100, 0, 0, 3600, 0);
    expect(p).not.toBeNull();
    if (!p) return;
    expect(p.x).toBeCloseTo(100, 5);
    expect(p.y).toBeCloseTo(0, 5);
    expect(p.z).toBeCloseTo(100 * Math.PI / 180, 5);
  });

  it('PA=90 sends the companion due east (+RA, +Y at the equator)', () => {
    const p = projectFromSepPa(100, 0, 0, 3600, 90);
    if (!p) return;
    expect(p.x).toBeCloseTo(100, 5);
    expect(p.y).toBeCloseTo(100 * Math.PI / 180, 5);
    expect(p.z).toBeCloseTo(0, 5);
  });

  it('returns null when the primary is at the origin', () => {
    expect(projectFromSepPa(0, 0, 0, 10, 0)).toBeNull();
  });

  it('preserves distance to within ~the small-angle correction', () => {
    // 1° offset at any distance: companion distance differs from primary
    // distance by sec(1°)-1 ≈ 1.52e-4 — well under 1%.
    const primaryDist = 100;
    const p = projectFromSepPa(primaryDist, 0, 0, 3600, 45);
    if (!p) return;
    expect(p.distPc / primaryDist - 1).toBeLessThan(1e-3);
  });
});

describe('statesOwnV', () => {
  it('trusts a companion\'s own WDS magnitude only where its pulsating primary\'s lies in the GCVS range', () => {
    const beside = (vRange: NamedStar['vRange'], magPri: number | null, magSec: number | null) => statesOwnV(multiplesRow({ magPri, magSec }), makeStar({ vRange }));
    expect(beside({ max: 1.9, min: 10.4 }, 6.8, 10.4)).toBe(true);
    expect(beside({ max: 5.89, min: 6.49 }, 4.9, 4.9)).toBe(false);
    expect([beside(null, 6.8, 10.4), beside({ max: 1.9, min: 10.4 }, 6.8, null), statesOwnV(multiplesRow({ magPri: 6.8, magSec: 10.4 }), null)]).toEqual([false, false, false]);
  });
});

describe('imputeCompanionAbsmag', () => {
  const primary = multiplesRow({ orbitRole: 'primary', comp: 'A', absmag: 1.45 });

  it('imputes from primary + Δmag when stage 6 tagged photometry as inherited', () => {
    const sec = multiplesRow({
      comp: 'B', absmag: 1.45, dmag: 9.91,
      photometryVia: 'system_inherited',
    });
    const r = imputeCompanionAbsmag(sec, primary, SPECTRAL_UNKNOWN);
    expect(litAbsmag(r)).toBeCloseTo(11.36, 4);
    expect(r?.source).toBe('dmag_imputed');
  });

  it('uses the secondary own absmag when photometry is its own', () => {
    const sec = multiplesRow({
      comp: 'B', absmag: 11.18, dmag: 9.7,
      photometryVia: 'printed_hip',
    });
    const r = imputeCompanionAbsmag(sec, primary, SPECTRAL_UNKNOWN);
    expect(litAbsmag(r)).toBe(11.18);
    expect(r?.source).toBe('own');
  });

  it('adds no Δmag to a primary holding another star\'s light, taking the row\'s own WDS magnitude (16492+4559 C)', () => {
    const primary = (gaiaOrigin: typeof OWN) => multiplesRow({ comp: 'B', orbitRole: 'primary', absmag: 1.2, distPc: 10, gaiaSourceId: '7', gaiaOrigin });
    const sec = multiplesRow({ comp: 'C', photometryVia: 'system_inherited', dmag: 0.1, magSec: 9.6, distPc: 10 });
    expect(imputeCompanionAbsmag(sec, primary(inheritedFrom('A', 'blend')), SPECTRAL_UNKNOWN)).toEqual({ absmag: 9.6, source: 'wds_mag' });
    expect(imputeCompanionAbsmag(sec, primary(OWN), SPECTRAL_UNKNOWN)?.source).toBe('dmag_imputed');
  });

  it('falls through to primary + Δmag when secondary absmag is null', () => {
    const sec = multiplesRow({
      comp: 'B', absmag: null, dmag: 9.91,
      photometryVia: 'none',
    });
    const r = imputeCompanionAbsmag(sec, primary, SPECTRAL_UNKNOWN);
    expect(litAbsmag(r)).toBeCloseTo(11.36, 4);
    expect(r?.source).toBe('dmag_imputed');
  });

  it('returns null when no path can produce an absmag', () => {
    const sec = multiplesRow({
      comp: 'B', absmag: null, dmag: null,
      photometryVia: 'none',
    });
    expect(imputeCompanionAbsmag(sec, primary, SPECTRAL_UNKNOWN)).toBeNull();
  });

  it('derives M_V from a curated per-component type when photometry is inherited and Δmag missing (Algol Aa2)', () => {
    const sec = multiplesRow({
      comp: '2', absmag: -0.112, dmag: null,
      photometryVia: 'system_inherited',
      spectVia: 'curated', spect: 'K0IV',
      ...ORBIT_ELEMENTS,
    });
    const info = classifyFromSimbad('K0IV')!;
    const r = imputeCompanionAbsmag(sec, primary, info);
    expect(r?.source).toBe('spectral');
    // K0IV = midpoint of K0V (5.9) and K0III (0.7).
    expect(litAbsmag(r)).toBeCloseTo(3.3, 4);
  });

  it('never lets the inherited absmag win over the spectral branch', () => {
    const sec = multiplesRow({
      comp: 'B', absmag: -5.47, dmag: null,
      photometryVia: 'system_inherited',
      spectVia: 'simbad', spect: 'M3V',
    });
    const info = classifyFromSimbad('M3V')!;
    const r = imputeCompanionAbsmag(sec, primary, info);
    expect(r?.source).toBe('spectral');
    expect(litAbsmag(r)).toBeGreaterThan(9);
  });

  it('keeps an orbital pair with only the system light as a no-light companion, carrying no magnitude', () => {
    const sec = multiplesRow({
      comp: '2', absmag: -0.112, dmag: null,
      photometryVia: 'system_inherited',
      spectVia: 'simbad_source_shared', spect: 'B8V',
      ...ORBIT_ELEMENTS,
    });
    expect(imputeCompanionAbsmag(sec, primary, classifyFromSimbad('B8V')!)).toEqual({ source: 'no_light' });
  });

  it('keeps an orbital pair nothing lights as a no-light companion too (10444-6000 Aa2)', () => {
    const unlit = multiplesRow({ comp: 'Aa2', absmag: null, dmag: null, photometryVia: 'none', ...ORBIT_ELEMENTS });
    expect(imputeCompanionAbsmag(unlit, { ...primary, absmag: null }, SPECTRAL_UNKNOWN)).toEqual({ source: 'no_light' });
  });

  it('drops an unlit companion whose primary is no record, its orbit unaddressable (05353-0524 Ab)', () => {
    const unlit = multiplesRow({ comp: 'Ab', absmag: null, dmag: null, photometryVia: 'none', ...ORBIT_ELEMENTS });
    expect(imputeCompanionAbsmag(unlit, { ...primary, absmag: null }, SPECTRAL_UNKNOWN, { ...SECONDARY_ROW, anchor: 'absent' })).toBeNull();
  });

  it('makes a blend-lit escape row with an orbit unlit, never its anchor\'s twin', () => {
    const blend = multiplesRow({ comp: 'B', absmag: -3.77, dmag: null, photometryVia: 'printed_hip', ...ORBIT_ELEMENTS });
    expect(imputeCompanionAbsmag(blend, primary, SPECTRAL_UNKNOWN, { ...ESCAPE_ROW, ownPhotometryIsAnchorBlend: true })).toEqual({ source: 'no_light' });
  });

  it('drops the invented twin when the pair has no renderable orbit', () => {
    const sec = multiplesRow({
      comp: 'B', absmag: -5.47, dmag: null,
      photometryVia: 'system_inherited',
      spectVia: 'simbad_source_shared', spect: 'M2Ia',
    });
    expect(
      imputeCompanionAbsmag(sec, primary, classifyFromSimbad('M2Ia')!),
    ).toBeNull();
  });

  it('a system\'s spect never routes through the spectral branch', () => {
    // The M2Ia string is the PRIMARY's class; deriving M_V from it
    // would re-mint the twin through the calibration table.
    const sec = multiplesRow({
      comp: 'B', absmag: null, dmag: null,
      photometryVia: 'none',
      spectVia: 'simbad_source_shared', spect: 'M2Ia',
    });
    expect(
      imputeCompanionAbsmag(sec, primary, classifyFromSimbad('M2Ia')!),
    ).toBeNull();
  });

  it('pair-row-primary escape falls back to the anchor absmag, not anchor + sub-pair Δmag (40 Eri B)', () => {
    const keidB = multiplesRow({
      comp: 'B', absmag: null, dmag: 1.64,
      photometryVia: 'none', spectVia: 'simbad', spect: 'DA2.9',
    });
    const r = imputeCompanionAbsmag(keidB, primary, classifyFromSimbad('DA2.9')!, ESCAPE_ROW);
    expect(r?.source).toBe('anchor_collocated');
    expect(litAbsmag(r)).toBe(1.45);
    const asSecondary = imputeCompanionAbsmag(keidB, primary, classifyFromSimbad('DA2.9')!);
    expect(asSecondary?.source).toBe('dmag_imputed');
    expect(litAbsmag(asSecondary)).toBeCloseTo(3.09, 4);
  });

  it('pair-row-primary escape still prefers the row own absmag when present', () => {
    const sec = multiplesRow({
      comp: 'B', absmag: 8.0, dmag: 1.64, photometryVia: 'printed_hip',
    });
    const r = imputeCompanionAbsmag(sec, primary, SPECTRAL_UNKNOWN, ESCAPE_ROW);
    expect(r?.source).toBe('own');
    expect(litAbsmag(r)).toBe(8.0);
  });

  describe('off a no-light anchor', () => {
    const NO_LIGHT_ANCHOR = { ...SECONDARY_ROW, anchor: 'no_light' } as const;

    it('reads no Δmag off it, falling to the row own WDS magnitude', () => {
      const sec = multiplesRow({
        comp: 'B', absmag: 1.45, dmag: 9.91, magSec: 9.5, distPc: 10,
        photometryVia: 'system_inherited',
      });
      expect(imputeCompanionAbsmag(sec, primary, SPECTRAL_UNKNOWN)?.source).toBe('dmag_imputed');
      expect(imputeCompanionAbsmag(sec, primary, SPECTRAL_UNKNOWN, NO_LIGHT_ANCHOR)).toEqual({ absmag: 9.5, source: 'wds_mag' });
    });

    it('never falls back to its collocated magnitude', () => {
      const keidB = multiplesRow({
        comp: 'B', absmag: null, dmag: 1.64,
        photometryVia: 'none', spectVia: 'simbad', spect: 'DA2.9',
      });
      expect(
        imputeCompanionAbsmag(keidB, primary, SPECTRAL_UNKNOWN, { ...NO_LIGHT_ANCHOR, anchorDmagApplies: false }),
      ).toBeNull();
    });
  });
});

describe('a no-light companion (53 Aqr Ab)', () => {
  const rows = () => [
    multiplesRow({
      systemId: '22265-1645-AB', orbitRole: 'primary', comp: 'A', hip: 110778,
      x_pc: 0, y_pc: 0, z_pc: 19.9, distPc: 19.9, absmag: 3.94, spect: 'G1V', photometryVia: 'printed_hip',
    }),
    multiplesRow({
      systemId: '22265-1645-AB', orbitRole: 'secondary', comp: 'B', absmag: 3.94, dmag: null, spect: 'G1V',
      spectVia: 'simbad_source_shared', distPc: 19.9, sepArcsec: 1.3, paDeg: 90, photometryVia: 'system_inherited',
      ...ORBIT_ELEMENTS,
    }),
  ];
  const anchor = () => makeStar({ x: 0, y: 0, z: 19.9, absmag: 3.94, hip: 110778, vVia: 'gaia_riello' });

  it('mints a record flagged no-light whose photometric fields carry no measurement', () => {
    const { newStars, codes, rewrites } = promote(rows(), [anchor()], inputs());
    expect(newStars).toHaveLength(1);
    const [b] = newStars;
    expect(b.flags & FLAG_NO_LIGHT).toBe(FLAG_NO_LIGHT);
    expect(b.flags & FLAG_BINARY_COMPANION_ONLY).toBe(FLAG_BINARY_COMPANION_ONLY);
    expect([b.absmag, b.ci, b.physicalRadius].every(Number.isNaN)).toBe(true);
    expect(b.spectral).toEqual(SPECTRAL_UNKNOWN);
    expect(b.spectDisplay).toBeNull();
    expect(codes['promotion.brightness.unlit']).toBe(1);
    expect(codes['promotion.colour.none']).toBe(0);
    expect(codes['promotion.dust.edenhofer2024.not-applied']).toBe(0);
    expect(codes['promotion.size.mint']).toBe(0);
    expect(rewrites.has(b)).toBe(false);
  });

  it('leaves its anchor undimmed: it carries none of the light', () => {
    const a = anchor();
    promote(rows(), [a], inputs());
    expect(a.absmag).toBe(3.94);
  });
});

describe('a pair anchored on a no-light record', () => {
  const rows = () => [
    multiplesRow({
      systemId: '06451-1643-AB', orbitRole: 'primary', comp: 'A', hip: 32349,
      x_pc: 0, y_pc: 0, z_pc: 2.637, distPc: 2.637, absmag: 1.45, photometryVia: 'printed_hip',
    }),
    multiplesRow({
      systemId: '06451-1643-AB', orbitRole: 'secondary', comp: 'B', absmag: 1.45, dmag: 2,
      distPc: 2.637, sepArcsec: 5, paDeg: 90, photometryVia: 'system_inherited',
    }),
  ];
  const anchor = (flags: number) => makeStar({ x: 0, y: 0, z: 2.637, absmag: 1.45, hip: 32349, flags });

  it('takes no light off it and is counted', () => {
    const { codes, stats, newStars } = promote(rows(), [anchor(FLAG_NO_LIGHT)], inputs());
    expect(newStars).toHaveLength(0);
    expect(codes['promotion.dropped.no-absmag']).toBe(1);
    expect(stats.companionAnchorNoLight).toBe(1);
  });

  it('reads the Δmag off a lit one', () => {
    const { codes, stats } = promote(rows(), [anchor(0)], inputs());
    expect(codes['promotion.brightness.dmag-imputed']).toBe(1);
    expect(stats.companionAnchorNoLight).toBe(0);
  });
});

describe('imputeCompanionAbsmag wds_mag tier', () => {
  it('derives M from the row own WDS mag at system distance when both dmag paths are unavailable', () => {
    const sec = multiplesRow({
      photometryVia: 'system_inherited', absmag: 1.45,
      dmag: null, magPri: 1.25, magSec: 9.5, distPc: 10,
    });
    const pri = multiplesRow({ orbitRole: 'primary', absmag: 1.45, distPc: 10 });
    const out = imputeCompanionAbsmag(sec, pri, SPECTRAL_UNKNOWN);
    expect(out).toEqual({ absmag: 9.5, source: 'wds_mag' });
  });

  it('a pair-row primary reads mag_pri, not mag_sec', () => {
    const row = multiplesRow({
      orbitRole: 'primary', photometryVia: 'none', absmag: null,
      magPri: 1.55, magSec: 4.8, distPc: 100,
    });
    const out = imputeCompanionAbsmag(row, null, SPECTRAL_UNKNOWN, ESCAPE_ROW);
    expect(out?.source).toBe('wds_mag');
    expect(litAbsmag(out)).toBeCloseTo(1.55 - 5, 6);
  });

  it('wds_mag beats the spectral calibration but loses to dmag imputation', () => {
    const withDmag = multiplesRow({
      photometryVia: 'system_inherited', absmag: 1.45,
      dmag: 2.0, magSec: 9.5, distPc: 10,
    });
    const pri = multiplesRow({ orbitRole: 'primary', absmag: 1.0, distPc: 10 });
    expect(imputeCompanionAbsmag(withDmag, pri, SPECTRAL_UNKNOWN)?.source)
      .toBe('dmag_imputed');
    const noDmag = multiplesRow({
      photometryVia: 'system_inherited', absmag: 1.45,
      dmag: null, magSec: 9.5, distPc: 10,
      spectVia: 'simbad', spect: 'K0IV',
    });
    const spectral = classifyFromSimbad('K0IV')!;
    expect(imputeCompanionAbsmag(noDmag, pri, spectral)?.source)
      .toBe('wds_mag');
  });

  it('anchor-blend own photometry is skipped when flagged (escape with inherited ids)', () => {
    const row = multiplesRow({
      orbitRole: 'primary', photometryVia: 'printed_hip', absmag: -3.77,
      magPri: 1.55, distPc: 100,
    });
    const out = imputeCompanionAbsmag(row, null, SPECTRAL_UNKNOWN, { ...ESCAPE_ROW, ownPhotometryIsAnchorBlend: true });
    expect(out?.source).toBe('wds_mag');
    expect(litAbsmag(out)).toBeCloseTo(-3.45, 6);
    // Without the flag the blend absmag would (wrongly) win as 'own'.
    expect(imputeCompanionAbsmag(row, null, SPECTRAL_UNKNOWN, ESCAPE_ROW)?.source)
      .toBe('own');
  });
});

describe('a deferred record shipped as its companion', () => {
  const rows = (abHip?: number) => [
    multiplesRow({
      systemId: '05123-0212-Aa,Ab', comp: 'Aa', hip: 24000, gaiaSourceId: '3214697293514063000',
      x_pc: 100, y_pc: 0, z_pc: 0, distPc: 100, absmag: 2.0, spect: 'B9',
      photometryVia: 'printed_hip', orbitRole: 'primary', sepArcsec: 2.0, paDeg: 90, dmag: 1.5,
    }),
    multiplesRow({
      systemId: '05123-0212-Aa,Ab', comp: 'Ab', gaiaSourceId: '3214697293514063616', hip: abHip,
      x_pc: 100, y_pc: 0, z_pc: 0, distPc: 100, photometryVia: 'system_inherited', orbitRole: 'secondary',
      sepArcsec: 2.0, paDeg: 90, dmag: 1.5,
    }),
  ];
  const anchor = () => makeStar({ hip: 24000, gaiaSourceId: '3214697293514063000', absmag: 2.0, x: 100, y: 0, z: 0 });
  const deferred: DeferredIdentity = {
    gaiaSourceId: '3214697293514063616', mintKey: '3214697293514063616',
    designations: { hip: null, hd: 33754, hr: null, flam: null, hdAlt: [], hrAlt: [], gl: null, tyc: '4755-226-1' },
  };
  const withDeferred = (d: DeferredIdentity) => inputs({ deferred: new Map([[d.mintKey, d]]) });

  it('carries the deferred row\'s designations onto the keyed mint (HD 33754)', () => {
    const { newStars } = promote(rows(), [anchor()], withDeferred(deferred));
    expect(newStars).toHaveLength(1);
    expect(newStars[0]).toMatchObject({ gaiaSourceId: '3214697293514063616', hd: 33754, tyc: '4755-226-1', hip: null });
    expect(newStars[0]).not.toHaveProperty('mintKey');
  });

  it('carries a bridged row\'s designations onto the mint of its synthetic key', () => {
    const [primary] = rows();
    const component = multiplesRow({
      systemId: '05123-0212-Aa,Ab', comp: 'Ab', gaiaSourceId: primary.gaiaSourceId, gaiaOrigin: inheritedFrom('Aa', 'blend'),
      hip: 24000, hipOrigin: inheritedFrom('Aa', 'blend'), x_pc: 100, y_pc: 0, z_pc: 0, distPc: 100,
      photometryVia: 'system_inherited', orbitRole: 'secondary', sepArcsec: 2.0, paDeg: 90, dmag: 1.5,
    });
    const { newStars } = promote([primary, component], [anchor()], withDeferred({ ...deferred, gaiaSourceId: null, mintKey: 'synth-05123-0212-Ab' }));
    expect(newStars).toHaveLength(1);
    expect(newStars[0]).toMatchObject({ gaiaSourceId: null, syntheticId: 'synth-05123-0212-Ab', hd: 33754, tyc: '4755-226-1' });
  });

  it('refuses to mint when the deferred row and multiples.tsv name different HIPs for the source', () => {
    expect(() => promote(rows(24001), [anchor()], withDeferred({ ...deferred, designations: { ...deferred.designations, hip: 24002 } }))).toThrow(/HIP 24002 .* HIP 24001/);
  });

  it('leaves a HIP to the record of the source its deferred row binds (03424-8001 B)', () => {
    const elsewhere = { ...deferred, gaiaSourceId: '3214697293514069999', mintKey: '3214697293514069999', designations: { ...deferred.designations, hip: 24001 } };
    const { newStars } = promote(rows(24001), [anchor()], withDeferred(elsewhere));
    expect(newStars[0]).toMatchObject({ gaiaSourceId: '3214697293514063616', hip: null });
  });

  it('mints no catalogue designation without a deferred row', () => {
    const { newStars } = promote(rows(), [anchor()], inputs());
    expect(newStars[0]).toMatchObject({ gaiaSourceId: '3214697293514063616', hd: null, tyc: null });
  });
});

describe('a pair whose two ends resolve to one record', () => {
  // p Eri's `01398-5612`: the A row carries B's HIP and Gaia cells, so the
  // cursor anchors on the B record and the B row's ids then strip as inherited.
  // That is the Sirius-B shape by identifiers alone, and the only thing that
  // separates them is the authority's component attribution — it already
  // letters the anchor record B, so there is no second star to mint.
  const selfPairRows = () => [
    multiplesRow({
      systemId: '01398-5612-AB', comp: 'A', hip: 7751,
      gaiaSourceId: '4911306239828325760',
      x_pc: 8, y_pc: 0, z_pc: 0, distPc: 8, absmag: 6.232, spect: 'K1',
      photometryVia: 'printed_hip', orbitRole: 'primary',
      sepArcsec: 11.3, paDeg: 185.0, dmag: 0.12,
    }),
    multiplesRow({
      systemId: '01398-5612-AB', comp: 'B', hip: 7751,
      gaiaSourceId: '4911306239828325760',
      x_pc: 8, y_pc: 0, z_pc: 0, distPc: 8, absmag: 6.232, spect: 'K1',
      photometryVia: 'system_inherited', orbitRole: 'secondary',
      sepArcsec: 11.3, paDeg: 185.0, dmag: 0.12,
    }),
  ];

  const pEriB = (overrides: Partial<Star> = {}) => makeStar({
    hip: 7751, gaiaSourceId: '4911306239828325760', hd: 10361, hr: 487,
    bayer: 'p', bayerComponent: 'B', absmag: 6.308, x: 8, y: 0, z: 0,
    ...overrides,
  });

  it('mints nothing when the authority letters the anchor as this component', () => {
    const anchor = pEriB();
    const { newStars, codes } = promote(
      selfPairRows(), [anchor], inputs(),
    );
    expect(codes['promotion.dropped.anchor-is-component']).toBe(1);
    expect(newStars).toHaveLength(0);
  });

  it('still mints the Sirius-B shape, where the anchor is a different component', () => {
    // Same identifiers on both rows — what makes Sirius B a real star is that
    // the authority attributes the anchor's designation to A, not to B.
    const anchor = pEriB({ bayerComponent: 'A' });
    const { newStars, codes } = promote(
      selfPairRows(), [anchor], inputs(),
    );
    expect(codes['promotion.dropped.anchor-is-component']).toBe(0);
    expect(newStars).toHaveLength(1);
  });

  it('still mints where the authority attributes no component at all', () => {
    const anchor = pEriB({ bayerComponent: null });
    const { newStars, codes } = promote(
      selfPairRows(), [anchor], inputs(),
    );
    expect(codes['promotion.dropped.anchor-is-component']).toBe(0);
    expect(newStars).toHaveLength(1);
  });
});

describe('anchor flux dimming', () => {
  // A structural member only bypasses the subset fit when the anchor's V is the
  // system blend, so every fixture below that exercises the bypass pins the
  // anchor to a printed tier.
  const blendAnchor = (overrides: Partial<Star> = {}) =>
    makeStar({
      hip: 7777, absmag: 1.0, x: 10, y: 0, z: 0,
      vVia: 'printed_hip', ...overrides,
    });

  const dimRows = (dmag: number | null, magSec: number | null = null) => [
    multiplesRow({
      systemId: 'WDS-9-AB', comp: 'A', hip: 7777,
      x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
      absmag: 1.0,
      photometryVia: 'printed_hip',
      astrometryVia: 'gaia_5p', orbitRole: 'primary',
      sepArcsec: 5.0, paDeg: 90.0, dmag, magPri: 1.0, magSec,
    }),
    multiplesRow({
      systemId: 'WDS-9-AB', comp: 'B', hip: 7777,
      x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
      absmag: 1.0,
      photometryVia: 'system_inherited',
      astrometryVia: 'system_inherited', orbitRole: 'secondary',
      sepArcsec: 5.0, paDeg: 90.0, dmag, magPri: 1.0, magSec,
    }),
  ];

  it('re-splits a dmag-imputed blend jointly: both members honest, total light conserved', () => {
    const anchor = blendAnchor();
    const { newStars, codes } = promote(dimRows(2.0), [anchor], inputs());
    expect(newStars).toHaveLength(1);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(codes['promotion.brightness.anchor-re-split']).toBe(1);
    // M_A = M_bl + 2.5·log10(1 + 10^(−0.4·2)) ≈ 1.15973; M_B = M_A + 2.
    expect(anchor.absmag).toBeCloseTo(1.15973, 4);
    expect(newStars[0].absmag).toBeCloseTo(3.15973, 4);
    const flux = (m: number) => Math.pow(10, -0.4 * m);
    const total = -2.5 * Math.log10(flux(anchor.absmag) + flux(newStars[0].absmag));
    expect(total).toBeCloseTo(1.0, 6);
  });

  it('a Δmag=0 twin splits the blend equally (Capella shape, never a gutted anchor)', () => {
    const anchor = blendAnchor();
    const { newStars, stats, codes } = promote(dimRows(0.0), [anchor], inputs());
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(stats.companionBlendDimSkipped).toBe(0);
    const half = 1.0 + 2.5 * Math.log10(2);
    expect(anchor.absmag).toBeCloseTo(half, 6);
    expect(newStars[0].absmag).toBeCloseTo(half, 6);
  });

  it('skips the wds_mag subtraction when the member is as bright as the blend (guard)', () => {
    const anchor = blendAnchor();
    // No dmag → the secondary takes wds_mag: M = 1.0 at 10 pc, equal to
    // the blend itself — subtracting it would zero the residual.
    const { stats, codes } = promote(dimRows(null, 1.0), [anchor], inputs());
    expect(codes['promotion.brightness.anchor-re-split']).toBe(0);
    expect(stats.companionBlendDimSkipped).toBe(1);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(0);
    expect(anchor.absmag).toBe(1.0);
  });

  it('dims under a printed tier even where the member kept its own Gaia source', () => {
    // A printed tier publishes one magnitude per catalogue ENTRY, so a member
    // sharing the entry's HIP is inside it and Gaia resolving the component
    // afterwards does not take its light back out. Identity decides membership
    // only at the tier that resolves per source — a gaia_riello anchor, where
    // an own source_id is `companionBlendDimGaiaResolved`.
    const anchor = blendAnchor();
    const rows = dimRows(2.0);
    rows[1].gaiaSourceId = '999900001111';
    const { newStars, codes } = promote(rows, [anchor], inputs());
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(anchor.absmag).toBeCloseTo(1.15973, 4);
    expect(newStars[0].absmag).toBeCloseTo(3.15973, 4);
  });

  it('holds an own-Gaia member out of a gaia_riello anchor, where the tier resolves per source', () => {
    const anchor = blendAnchor({ vVia: 'gaia_riello' });
    const rows = dimRows(2.0);
    rows[1].gaiaSourceId = '999900001111';
    const { stats, codes } = promote(rows, [anchor], inputs());
    expect(stats.companionBlendDimGaiaResolved).toBe(1);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(0);
    expect(anchor.absmag).toBe(1.0);
  });

  const blendMag = (...mags: number[]) =>
    -2.5 * Math.log10(mags.reduce((f, m) => f + Math.pow(10, -0.4 * m), 0));

  // HD 18455's shape: a sub-arcsec pair whose secondary row carries the
  // anchor's HIP and Gaia source, so promotion strips both and mints a synth
  // record. The anchor's V comes from Gaia (the fixture default), which is what
  // makes the shared identifier stop implying the light is shared.
  const gaiaAnchorRows = (magPri: number, magSec: number, distPc: number) => [
    multiplesRow({
      systemId: '02572-2458-AB', comp: 'A', hip: 13772,
      gaiaSourceId: '5076269164798851712',
      x_pc: distPc, y_pc: 0, z_pc: 0, distPc,
      absmag: 0,
      photometryVia: 'printed_hip',
      astrometryVia: 'hip2_long_baseline', orbitRole: 'primary',
      sepArcsec: 0.1, paDeg: 110.0, dmag: magSec - magPri, magPri, magSec,
    }),
    multiplesRow({
      systemId: '02572-2458-AB', comp: 'B', hip: 13772,
      gaiaSourceId: '5076269164798851712',
      x_pc: distPc, y_pc: 0, z_pc: 0, distPc,
      absmag: 0,
      photometryVia: 'system_inherited',
      astrometryVia: 'hip2_long_baseline', orbitRole: 'secondary',
      sepArcsec: 0.1, paDeg: 110.0, dmag: magSec - magPri, magPri, magSec,
    }),
  ];

  it('no dim when the Gaia-derived anchor V already reads as one component (HD 18455)', () => {
    // Gaia DR3 5076269164798851712 → Riello 2021
    // (/data/papers/index.md#riello2021) V 8.040 at 22.467 pc, which is
    // WDS's component A (8.06), not the AB blend (7.37) SIMBAD prints as
    // V = 7.331. B's light was never in it, so the pre-cascade dim of
    // +0.684 mag would subtract the companion a second time.
    const anchor = makeStar({
      hip: 13772, gaiaSourceId: '5076269164798851712',
      absmag: 8.040 - 5 * Math.log10(22.466861 / 10),
      x: 22.466861, y: 0, z: 0,
    });
    const rows = gaiaAnchorRows(8.06, 8.20, 22.466861);
    const untouched = anchor.absmag;
    const { newStars, stats, codes } = promote(rows, [anchor], inputs());
    expect(newStars).toHaveLength(1);
    expect(newStars[0].syntheticId).toBe('synth-02572-2458-B');
    expect(codes['promotion.existing.anchor-dimmed']).toBe(0);
    expect(stats.companionBlendDimOutside).toBe(1);
    expect(anchor.absmag).toBe(untouched);
    expect(anchor.absmag).toBeCloseTo(6.2823, 4);
  });

  it('still dims when the Gaia-derived anchor V reads as the blend (unresolved pair)', () => {
    // Same identifier shape, same 0.1″ separation — but here Gaia fit the pair
    // as one photocentre, so the transformed V lands on the A+B blend and the
    // companion's light IS being double-counted.
    const anchor = makeStar({
      hip: 13772, gaiaSourceId: '5076269164798851712',
      absmag: blendMag(10.50, 10.50), x: 10, y: 0, z: 0,
    });
    const rows = gaiaAnchorRows(10.50, 10.50, 10);
    const { newStars, stats, codes } = promote(rows, [anchor], inputs());
    expect(stats.companionBlendDimGaiaResolved).toBe(0);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(anchor.absmag).toBeCloseTo(10.50, 3);
    expect(newStars[0].absmag).toBeCloseTo(10.50, 3);
  });

  it("a member with its own Gaia source never dims a Gaia-derived anchor (HD 153557's 5″ B)", () => {
    // WDS reads A at 7.93 and B 2.92 mag down; the anchor's Riello 2021
    // (/data/papers/index.md#riello2021) V is 7.806,
    // which the pair blend (7.859) fits better than A alone — so the subset
    // solve WOULD dim it. Gaia gave B its own source at 5″ separation, which
    // settles it: B's light is not in the anchor's G, whatever the fit prefers.
    const rows = () => {
      const r = gaiaAnchorRows(7.93, 10.85, 17.93);
      r[1].gaiaSourceId = '1408029509583934464';
      r[1].hip = null;
      r[1].photometryVia = 'gaia_riello';
      r[1].absmag = 10.0316;
      return r;
    };
    const absmag = 7.806 - 5 * Math.log10(17.93 / 10);
    const gaia = makeStar({
      hip: 13772, gaiaSourceId: '5076269164798851712', absmag,
      x: 17.93, y: 0, z: 0,
    });
    const gaiaAnchor = promote(
      rows(), [gaia], inputs(),
    );
    expect(gaiaAnchor.stats.companionBlendDimGaiaResolved).toBe(1);
    expect(gaiaAnchor.codes['promotion.existing.anchor-dimmed']).toBe(0);
    expect(gaia.absmag).toBe(absmag);

    // Under a printed V the same 5″ member is still a candidate: Hipparcos
    // published one magnitude for the entry whether or not Gaia later split it.
    const printed = makeStar({
      hip: 13772, gaiaSourceId: '5076269164798851712', absmag,
      x: 17.93, y: 0, z: 0, vVia: 'printed_hip',
    });
    const printedAnchor = promote(
      rows(), [printed], inputs(),
    );
    expect(printedAnchor.stats.companionBlendDimGaiaResolved).toBe(0);
    expect(printedAnchor.codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(printed.absmag).toBeGreaterThan(absmag);
  });

  it('an unfittable structural member dims only under a printed anchor V', () => {
    // No WDS magnitudes reach the fit, so nothing can test membership. Under a
    // printed V the blend claim holds by construction and the member dims the
    // anchor; under a Gaia V there is no evidence its light is in there.
    const noWdsMags = () => {
      const rows = gaiaAnchorRows(0, 0, 10);
      for (const r of rows) { r.magPri = null; r.magSec = null; r.dmag = 2.0; }
      return rows;
    };
    const printed = makeStar({
      hip: 13772, gaiaSourceId: '5076269164798851712', absmag: 1.0,
      x: 10, y: 0, z: 0, vVia: 'printed_hip',
    });
    const printedAnchor = promote(
      noWdsMags(), [printed], inputs(),
    );
    expect(printedAnchor.codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(printed.absmag).toBeCloseTo(1.15973, 4);

    const gaia = makeStar({
      hip: 13772, gaiaSourceId: '5076269164798851712', absmag: 1.0,
      x: 10, y: 0, z: 0,
    });
    const gaiaAnchor = promote(
      noWdsMags(), [gaia], inputs(),
    );
    expect(gaiaAnchor.codes['promotion.existing.anchor-dimmed']).toBe(0);
    expect(gaiaAnchor.stats.companionBlendDimUnfit).toBe(1);
    expect(gaia.absmag).toBe(1.0);
  });

  // Subset-solve fixtures: the anchor's AT-HYG magnitude is set to the
  // WDS pair blend (or the primary alone), distPc=10 so distance modulus
  // and de-extinction both vanish and observed = absolute magnitudes.
  const solveRows = (over1: MultiplesRowOverrides, over2?: MultiplesRowOverrides) => {
    const rows = [
      multiplesRow({
        systemId: 'WDS-9-AB', comp: 'A', hip: 7777,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        absmag: 1.0,
        photometryVia: 'printed_hip',
        astrometryVia: 'gaia_5p', orbitRole: 'primary',
        sepArcsec: 5.0, paDeg: 90.0,
      }),
      multiplesRow({
        systemId: 'WDS-9-AB', comp: 'B',
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        photometryVia: 'system_inherited',
        astrometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 5.0, paDeg: 90.0,
        ...over1,
      }),
    ];
    if (over2) {
      rows.push(
        multiplesRow({
          systemId: 'WDS-9-AD', comp: 'A', hip: 7777,
          x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
          absmag: 1.0,
          photometryVia: 'printed_hip',
          astrometryVia: 'gaia_5p', orbitRole: 'primary',
          sepArcsec: 9.0, paDeg: 45.0,
        }),
        multiplesRow({
          systemId: 'WDS-9-AD', comp: 'D',
          x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
          photometryVia: 'system_inherited',
          astrometryVia: 'system_inherited', orbitRole: 'secondary',
          sepArcsec: 9.0, paDeg: 45.0,
          ...over2,
        }),
      );
    }
    return rows;
  };

  it('subset solve dims via an identifier-less synth member when the anchor mag reads as the blend (Polaris Ab shape)', () => {
    const blend = blendMag(2.1, 4.1);
    const anchor = blendAnchor({ absmag: blend });
    const rows = solveRows({ dmag: 2.0, magPri: 2.1, magSec: 4.1 });
    rows[0].absmag = blend;
    const { newStars, codes } = promote(rows, [anchor], inputs());
    expect(newStars).toHaveLength(1);
    expect(newStars[0].syntheticId).not.toBeNull();
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    // Anchor re-splits to its own component light: M_blend + 2.5·log₁₀(1 + 10^(−0.8)) ≈ magPri.
    expect(anchor.absmag).toBeCloseTo(2.1, 3);
    expect(newStars[0].absmag).toBeCloseTo(4.1, 3);
  });

  it('subset solve attributes the blend to the fitting member only (36 Oph D shape)', () => {
    const blend = blendMag(2.0, 3.0); // anchor blends A+B; D is NOT inside
    const anchor = blendAnchor({ absmag: blend });
    const rows = solveRows(
      // B: own gaia + own photometry — independent brightness.
      {
        gaiaSourceId: '999900001111', photometryVia: 'printed_hip',
        absmag: 3.0, dmag: 1.0, magPri: 2.0, magSec: 3.0,
      },
      // D: identifier-less synth, blend-relative brightness.
      { dmag: 4.0, magPri: 2.0, magSec: 6.0 },
    );
    rows[0].absmag = blend;
    rows[2].absmag = blend;
    const { newStars, stats, codes } = promote(rows, [anchor], inputs());
    expect(newStars).toHaveLength(2);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(stats.companionBlendDimOutside).toBe(1); // D left outside the winning subset
    // B's flux subtracts out; the anchor lands on its own component light.
    expect(anchor.absmag).toBeCloseTo(2.0, 3);
  });

  it('no dim when the blend hypothesis is degenerate with anchor-alone (Sirius Δmag≈10 shape)', () => {
    const blend = blendMag(2.0, 12.0); // differs from magPri by ~1e-4 mag
    const anchor = blendAnchor({ absmag: blend });
    const rows = solveRows({
      gaiaSourceId: '999900001111', photometryVia: 'printed_hip',
      absmag: 12.0, dmag: 10.0, magPri: 2.0, magSec: 12.0,
    });
    rows[0].absmag = blend;
    const { stats, codes } = promote(rows, [anchor], inputs());
    expect(codes['promotion.existing.anchor-dimmed']).toBe(0);
    expect(stats.companionBlendDimOutside).toBe(1);
    expect(anchor.absmag).toBe(blend);
  });

  it('joint N-member split conserves total flux across two blend-relative members', () => {
    const blend = blendMag(2.0, 3.0, 4.0);
    const anchor = blendAnchor({ absmag: blend });
    const rows = solveRows(
      { dmag: 1.0, magPri: 2.0, magSec: 3.0 },
      { dmag: 2.0, magPri: 2.0, magSec: 4.0 },
    );
    rows[0].absmag = blend;
    rows[2].absmag = blend;
    const { newStars, codes } = promote(rows, [anchor], inputs());
    expect(newStars).toHaveLength(2);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(anchor.absmag).toBeCloseTo(2.0, 3);
    const total = blendMag(anchor.absmag, newStars[0].absmag, newStars[1].absmag);
    expect(total).toBeCloseTo(blend, 6);
  });

  // AR Cas' shape: WDS prints mag_pri for the whole subtree of the letter its
  // row pairs, so the top-level A,C row's 4.87 already sums the sub-letters
  // while the Aa,Ab row's 5.02 is A's own light. Only the most-decomposed value
  // names what the re-split's residual represents, and it is also the Δ
  // reference every dmag_imputed member is measured from.
  const depthRows = (
    over1: MultiplesRowOverrides,
    over2: MultiplesRowOverrides,
    secondCursorComp: string,
  ) => {
    const blend = blendMag(5.02, 7.42);
    const rows = solveRows(over1, over2);
    rows[0].absmag = blend;
    rows[2].absmag = blend;
    rows[2].comp = secondCursorComp;
    return rows;
  };

  it('anchor-alone is the DEEPEST mag_pri across the anchor rows, not the first', () => {
    const blend = blendMag(5.02, 7.42);
    const anchor = blendAnchor({ absmag: blend });
    const rows = depthRows(
      // A,C FIRST — a top-level row whose mag_pri is the brighter A blend. The
      // ordering is the point: taking whichever row comes first picks this one.
      { dmag: 4.13, magPri: 4.87, magSec: 9.00 },
      // Aa,Ab: the decomposed row. Ab is Δ2.40 off Aa's own 5.02.
      { dmag: 2.40, magPri: 5.02, magSec: 7.42 },
      'Aa',
    );
    const { newStars, stats, codes } = promote(rows, [anchor], inputs());
    expect(newStars).toHaveLength(2);
    // Against 4.87 no hypothesis beats "anchor alone" by the decisive margin
    // and nothing dims at all; against 5.02 the {Ab} subset lands exactly on
    // the anchor's magnitude.
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(stats.companionBlendDimOutside).toBe(1);
    expect(anchor.absmag).toBeCloseTo(5.02, 3);
    // The Δ reference is that same deepest value: 7.42 − 5.02, never 7.42 − 4.87.
    expect(newStars[1].absmag - anchor.absmag).toBeCloseTo(2.40, 9);
  });

  // The reason depth replaced "faintest": identical magnitudes, but both rows
  // now pair the SAME top-level letter, so 5.02 is a second measurement of A's
  // subtree (different band or epoch) rather than a decomposition of it.
  // Selecting it would claim a split that is not there — silently, since the
  // fit still solves — and hand the 0.15 mag difference to the members.
  it('two rows at one depth take the brightest — a band disagreement is not a decomposition', () => {
    const blend = blendMag(5.02, 7.42);
    const anchor = blendAnchor({ absmag: blend });
    const rows = depthRows(
      { dmag: 4.13, magPri: 4.87, magSec: 9.00 },
      { dmag: 2.40, magPri: 5.02, magSec: 7.42 },
      'A',
    );
    const { stats, codes } = promote(rows, [anchor], inputs());
    expect(codes['promotion.existing.anchor-dimmed']).toBe(0);
    expect(stats.companionBlendDimOutside).toBe(2);
    expect(anchor.absmag).toBe(blend);
  });

  it('componentDepth walks the same designator levels parentComponentToken does', () => {
    expect(componentDepth('A')).toBe(1);
    expect(componentDepth('Aa')).toBe(2);
    expect(componentDepth('Aa1')).toBe(3);
    expect(componentDepth('')).toBe(0);
    // Compounds are aggregates, not sub-letters: shallower than a single
    // letter despite being longer (η CrB's AB,E row blends A+B into mag_pri).
    expect(componentDepth('AB')).toBe(0);
    expect(componentDepth('ABC')).toBe(0);
    // WDS concatenates at whichever level it aggregates, so the rule is two
    // designators at ONE level, not two capitals. 'Aab' is Aa+Ab and would
    // otherwise score 3 — the deepest rank there is, on an aggregate. It is in
    // multiples.tsv today (15169-6057), inert only because that cursor carries
    // no identifier for an anchor to resolve.
    expect(componentDepth('Aab')).toBe(0);
    expect(componentDepth('Aa12')).toBe(0);
    // Single designators at every level still walk, including the truncated
    // secondary forms Stage 6 emits.
    expect(componentDepth('Ab1')).toBe(3);
    expect(componentDepth('b1')).toBe(2);
  });

  // η CrB's shape: the AB cursor prints A's own 5.64, the AB,E cursor prints
  // 4.98 for the A+B aggregate. Ranking "AB" by its length would make the
  // BLEND the anchor's own light and stop the pair re-splitting at all.
  it('a compound anchor letter never outranks a single letter', () => {
    const blend = blendMag(5.64, 5.95);
    const anchor = blendAnchor({ absmag: blend });
    const rows = depthRows(
      { dmag: 0.31, magPri: 5.64, magSec: 5.95 },
      { dmag: 12.02, magPri: 4.98, magSec: 17.00 },
      'AB',
    );
    rows[0].absmag = blend;
    rows[2].absmag = blend;
    const { codes } = promote(rows, [anchor], inputs());
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(anchor.absmag).toBeCloseTo(5.64, 3);
  });

  // HD 64315's shape: multiples.tsv carries a system distance that predates the
  // record's own override stack (its rows say 12.66 kpc against a Bailer-Jones 2021
  // (/data/papers/index.md#bailerjones2021) 6.2 kpc), and the observed frame every hypothesis is compared against has
  // to be the one the anchor's absmag was actually derived at.
  it('the observed frame comes from the anchor position, not the row dist_pc', () => {
    const blend = blendMag(2.1, 4.1);
    const rows = (rowDistPc: number | null) => {
      const r = solveRows({ dmag: 2.0, magPri: 2.1, magSec: 4.1 });
      r[0].absmag = blend;
      for (const row of r) row.distPc = rowDistPc;
      return r;
    };
    // A row distance 10× the record's would put the observed frame 5 mag off,
    // where every subset fits worse than leaving the anchor alone.
    const stale = blendAnchor({ absmag: blend });
    const staleRun = promote(
      rows(100), [stale], inputs(),
    );
    expect(staleRun.codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(stale.absmag).toBeCloseTo(2.1, 3);

    // And a row with no distance at all no longer strands the fit as unfittable.
    const absent = blendAnchor({ absmag: blend });
    const absentRun = promote(
      rows(null), [absent], inputs(),
    );
    expect(absentRun.stats.companionBlendDimUnfit).toBe(0);
    expect(absentRun.codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(absent.absmag).toBeCloseTo(2.1, 3);
  });

  // The gate the identifier discriminator cannot supply: a member with no own
  // source_id offers no evidence either way, so a 525″ companion fitting the
  // blend by luck used to dim the anchor (σ Ori I, AR Cas I).
  const sepRows = (sepArcsec: number | null) => {
    const rows = solveRows({ dmag: 2.0, magPri: 2.1, magSec: 4.1, sepArcsec });
    rows[0].absmag = blendMag(2.1, 4.1);
    rows[0].sepArcsec = sepArcsec;
    return rows;
  };
  const dimAt = (sepArcsec: number | null, anchorOver: Partial<Star> = {}) => {
    const anchor = blendAnchor({ absmag: blendMag(2.1, 4.1), ...anchorOver });
    const { stats, codes } = promote(
      sepRows(sepArcsec), [anchor], inputs(),
    );
    return { anchor, stats, codes };
  };

  it('holds a member past the printed tier blending scale out of the blend', () => {
    const inside = dimAt(PRINTED_BLEND_MAX_SEP_ARCSEC);
    expect(inside.codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(inside.stats.companionBlendDimBeyondSeparation).toBe(0);
    expect(inside.anchor.absmag).toBeCloseTo(2.1, 3);

    // The same fit, one hundredth of an arcsecond wider: identical photometry,
    // opposite verdict, because the bound is the discriminator now.
    const outside = dimAt(PRINTED_BLEND_MAX_SEP_ARCSEC + 0.01);
    expect(outside.codes['promotion.existing.anchor-dimmed']).toBe(0);
    expect(outside.stats.companionBlendDimBeyondSeparation).toBe(1);
    expect(outside.anchor.absmag).toBe(blendMag(2.1, 4.1));
  });

  it('applies the Gaia deblending bound instead when the anchor V came from Gaia', () => {
    // 5″ is inside a printed Hipparcos entry and far outside one DR3 source.
    expect(dimAt(5.0).codes['promotion.existing.anchor-dimmed']).toBe(1);
    const gaia = dimAt(5.0, { vVia: 'gaia_riello' });
    expect(gaia.codes['promotion.existing.anchor-dimmed']).toBe(0);
    expect(gaia.stats.companionBlendDimBeyondSeparation).toBe(1);
    expect(dimAt(GAIA_BLEND_MAX_SEP_ARCSEC, { vVia: 'gaia_riello' })
      .codes['promotion.existing.anchor-dimmed']).toBe(1);
  });

  // AU Mic AB's shape. A minted member never reaches the gate with no
  // separation (the row drops for want of a position first), so the case only
  // arises for a member that is already its own record — which is exactly the
  // population unconditional registration got wrong.
  it('excludes an existing member whose pair WDS published no separation for', () => {
    const blend = blendMag(2.1, 4.1);
    const anchor = blendAnchor({ absmag: blend });
    const member = makeStar({
      gaiaSourceId: '4242424242', absmag: 4.1, x: 10, y: 0, z: 0,
    });
    const rows = solveRows({
      gaiaSourceId: '4242424242', dmag: 2.0, magPri: 2.1, magSec: 4.1,
      sepArcsec: null,
    });
    rows[0].absmag = blend;
    rows[0].sepArcsec = null;
    const { stats, codes } = promote(
      rows, [anchor, member], inputs(),
    );
    expect(familyTotal(codes, 'adopted')).toBe(1);
    expect(stats.companionBlendDimBeyondSeparation).toBe(1);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(0);
    expect(anchor.absmag).toBe(blend);
  });

  it('a structural member skips the gate — a shared id outranks the threshold', () => {
    // Both rows carry the anchor's HIP, so the ids strip and the member is
    // structural: the catalogue itself says it could not separate them.
    const anchor = blendAnchor({ absmag: blendMag(2.1, 4.1) });
    const rows = solveRows({
      hip: 7777, dmag: 2.0, magPri: 2.1, magSec: 4.1, sepArcsec: 400.0,
    });
    rows[0].absmag = blendMag(2.1, 4.1);
    rows[0].sepArcsec = 400.0;
    const { stats, codes } = promote(rows, [anchor], inputs());
    expect(stats.companionBlendDimBeyondSeparation).toBe(0);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(anchor.absmag).toBeCloseTo(2.1, 3);
  });

  // The exemption is not the printed tier's fit bypass: a Gaia-tier anchor's
  // structural member still argues its membership through the solve, but the
  // angular bound must not reach it either. Its ids were the anchor's, so it
  // shares the source whose G the anchor's V came through and is inside that
  // measurement by construction — evidence about THIS pair, which outranks a
  // population threshold calibrated at 1″.
  it('a structural member skips the gate on a Gaia tier too, at 400 times the bound', () => {
    const blend = blendMag(2.1, 4.1);
    const anchor = blendAnchor({ absmag: blend, vVia: 'gaia_riello' });
    const rows = solveRows({
      hip: 7777, dmag: 2.0, magPri: 2.1, magSec: 4.1, sepArcsec: 400.0,
    });
    rows[0].absmag = blend;
    rows[0].sepArcsec = 400.0;
    const { stats, codes } = promote(rows, [anchor], inputs());
    expect(stats.companionBlendDimBeyondSeparation).toBe(0);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(anchor.absmag).toBeCloseTo(2.1, 3);
  });

  // ξ UMa's shape: the member is its own first-class record, so it never reaches
  // the minting path and the anchor used to keep the pair's combined light.
  it('dims via a member that is already its own catalog record', () => {
    const blend = blendMag(2.1, 4.1);
    const anchor = blendAnchor({ absmag: blend });
    const member = makeStar({
      gaiaSourceId: '4242424242', absmag: 4.1, x: 10, y: 0, z: 0,
    });
    const rows = solveRows({
      gaiaSourceId: '4242424242', dmag: 2.0, magPri: 2.1, magSec: 4.1,
    });
    rows[0].absmag = blend;
    const { newStars, codes } = promote(
      rows, [anchor, member], inputs(),
    );
    expect(newStars).toHaveLength(0);
    expect(familyTotal(codes, 'adopted')).toBe(1);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    // Its own measurement is subtracted; the record itself is never rewritten.
    expect(member.absmag).toBe(4.1);
    expect(anchor.absmag).toBeCloseTo(2.1, 3);
    expect(blendMag(anchor.absmag, member.absmag)).toBeCloseTo(blend, 6);
  });

  // ξ Sco B sits 3.4 pc past A. Subtracting absolute fluxes would treat it as
  // if it shared A's distance and overshoot; only the observed frame conserves
  // what the catalogue actually measured.
  it('subtracts an existing member at its own distance, in the apparent frame', () => {
    const blendApparent = blendMag(2.1, 4.1);
    const anchor = blendAnchor({ absmag: blendApparent });
    // Twice the anchor's distance: same absmag, 1.505 mag fainter as seen.
    const member = makeStar({
      gaiaSourceId: '4242424242', absmag: 4.1, x: 20, y: 0, z: 0,
    });
    const rows = solveRows({
      gaiaSourceId: '4242424242', dmag: 2.0, magPri: 2.1, magSec: 4.1,
    });
    rows[0].absmag = blendApparent;
    const { codes } = promote(
      rows, [anchor, member], inputs(),
    );
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    const memberApparent = 4.1 + 5 * Math.log10(20 / 10);
    // distPc=10 for the anchor, so its absmag and apparent magnitude coincide.
    expect(anchor.absmag).toBeCloseTo(
      -2.5 * Math.log10(10 ** (-0.4 * blendApparent) - 10 ** (-0.4 * memberApparent)),
      6,
    );
    // And it is brighter than the same-distance answer: less flux came out.
    expect(anchor.absmag).toBeLessThan(2.1);
  });

  // The decisive margin compares hypotheses to EACH OTHER and says nothing
  // about whether any of them is right, so an anchor whose observed magnitude
  // matches neither "alone" nor any blend still dimmed by whichever missed by
  // less — WDS pair mags in a non-V band, or estimates.
  const misfitAt = (anchorOffset: number) => {
    const blend = blendMag(2.1, 4.1);
    // Move the anchor's own magnitude away from every hypothesis at once.
    const anchor = blendAnchor({ absmag: blend - anchorOffset });
    const rows = solveRows({ dmag: 2.0, magPri: 2.1, magSec: 4.1 });
    rows[0].absmag = blend;
    const { stats, codes } = promote(rows, [anchor], inputs());
    return { ...stats, dimmed: codes['promotion.existing.anchor-dimmed'] };
  };

  it('refuses the dim when the winning hypothesis matches nothing', () => {
    // distPc=10, so an absmag offset is an observed-frame offset one-for-one.
    const inside = misfitAt(ANCHOR_DIM_MAX_FIT_RESIDUAL_MAG - 0.01);
    expect(inside.dimmed).toBe(1);
    expect(inside.companionBlendDimMisfit).toBe(0);

    const outside = misfitAt(ANCHOR_DIM_MAX_FIT_RESIDUAL_MAG + 0.01);
    expect(outside.dimmed).toBe(0);
    expect(outside.companionBlendDimMisfit).toBe(1);
    expect(outside.companionBlendDimOutside).toBe(0);
  });

  it('a refused fit still lets structural members dim — identity is not a fit', () => {
    // Both rows carry the anchor's HIP: the catalogue could not separate them,
    // which is evidence about this pair rather than a verdict from the solve.
    const blend = blendMag(2.1, 4.1);
    const anchor = blendAnchor({ absmag: blend - 2.0 });
    const rows = solveRows({ hip: 7777, dmag: 2.0, magPri: 2.1, magSec: 4.1 });
    rows[0].absmag = blend;
    const { stats, codes } = promote(rows, [anchor], inputs());
    expect(stats.companionBlendDimMisfit).toBe(0);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
  });

  it('subtracts an existing member once when two cursors pair it with the anchor', () => {
    const blend = blendMag(2.1, 4.1);
    const anchor = blendAnchor({ absmag: blend });
    const member = makeStar({
      gaiaSourceId: '4242424242', absmag: 4.1, x: 10, y: 0, z: 0,
    });
    const shared = { gaiaSourceId: '4242424242', dmag: 2.0, magPri: 2.1, magSec: 4.1 };
    const rows = solveRows(shared, shared);
    rows[0].absmag = blend;
    rows[2].absmag = blend;
    // The AD cursor names the same record under comp D — one member, two rows.
    rows[3].comp = 'B';
    const { codes } = promote(
      rows, [anchor, member], inputs(),
    );
    expect(familyTotal(codes, 'adopted')).toBe(2);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(anchor.absmag).toBeCloseTo(2.1, 3);
  });

  // HD 75632's shape, pushed until it changes the verdict rather than just the
  // emitted value. An already-in-catalog member contributes the light its OWN
  // record carries, not WDS's mag_sec for the pair (B's Gaia photometry is
  // 0.47 mag off it in the real system), so the solve has to be judged on the
  // same magnitude the subtraction removes. Judging {B} on mag_sec and then
  // subtracting the record leaves the result unbounded by either gate.
  const disagreeingMember = (anchorAbsmag: number, memberAbsmag: number) => {
    const anchor = blendAnchor({ absmag: anchorAbsmag });
    const member = makeStar({
      gaiaSourceId: '4242424242', absmag: memberAbsmag, x: 10, y: 0, z: 0,
    });
    const rows = solveRows({
      gaiaSourceId: '4242424242', dmag: 2.0, magPri: 2.1, magSec: 4.1,
    });
    rows[0].absmag = anchorAbsmag;
    const { stats, codes } = promote(
      rows, [anchor, member], inputs(),
    );
    return { anchor, member, stats, codes };
  };

  it('judges an existing member on its own light, not the pair mag_sec it disagrees with', () => {
    // distPc=10 throughout, so absmag and observed magnitude coincide. The
    // record is 1.9 mag brighter than mag_sec 4.1 claims: on mag_sec, {B} fits
    // the 2.0 entry to 0.06 mag and wins decisively — and then subtracting the
    // record's real 2.2 drops the anchor to 3.93, a 1.9 mag move certified by a
    // 0.06 mag fit. On the record's own light nothing beats anchor-alone.
    const { anchor, stats, codes } = disagreeingMember(2.0, 2.2);
    expect(familyTotal(codes, 'adopted')).toBe(1);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(0);
    expect(stats.companionBlendDimOutside).toBe(1);
    expect(anchor.absmag).toBe(2.0);
  });

  it('and admits the conserving dim that same disagreement used to refuse', () => {
    // The mirror case: against a 1.5 entry, mag_sec puts every hypothesis past
    // ANCHOR_DIM_MAX_FIT_RESIDUAL_MAG (best 0.44) and the fit is refused as
    // matching nothing, while the member's own 2.2 fits to 0.10 and conserves
    // exactly. The gate now measures the light that will actually be subtracted.
    const { anchor, member, stats, codes } = disagreeingMember(1.5, 2.2);
    expect(stats.companionBlendDimMisfit).toBe(0);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(anchor.absmag).toBeCloseTo(2.3078, 4);
    expect(blendMag(anchor.absmag, member.absmag)).toBeCloseTo(1.5, 9);
  });
});

describe('adjustMinted', () => {
  it('records one post-pass and refuses a second', () => {
    const b: LitBrightness = { source: 'own', spectMsFromOwnAbsmag: false, ci: 'own', av: 0, adjustment: null };
    adjustMinted(b, { pass: 'blend-split', n: 2 });
    expect(b.adjustment).toEqual({ pass: 'blend-split', n: 2 });
    expect(() => adjustMinted(b, { pass: 'anchor-re-split', anchorIdx: 1 })).toThrow(/anchor-re-split after blend-split/);
  });
});

describe('companionCi', () => {
  const wdInfo = classifyFromSimbad('DA1.9')!;
  const mDwarfInfo = classifyFromSimbad('M3V')!;

  it('derives a hot-WD B-V from the WD subclass when ci is inherited', () => {
    const sec = multiplesRow({
      comp: 'B', ci: 0.009,
      photometryVia: 'system_inherited',
    });
    const { value: bv, via } = companionCi(sec, wdInfo, 0);
    expect(via).toBe('spectral_derived');
    // T_eff(DA1.9) = 50400/2 = 25200 K → the inverse of Ballesteros 2012
    // (/data/papers/index.md#ballesteros2012) eq. 14 ≈ -0.44.
    // The shader's LUT clamps to BV_MIN=-0.4 at lookup time; we store
    // the unclamped value so the raw temperature stays recoverable.
    expect(bv).toBeLessThan(-0.4);
    expect(bv).toBeGreaterThan(-0.5);
  });

  it('uses row.ci when the secondary carries its own photometry', () => {
    const sec = multiplesRow({
      comp: 'B', ci: 1.42, photometryVia: 'printed_hip',
    });
    expect(companionCi(sec, mDwarfInfo, 0)).toEqual({ value: 1.42, via: 'own' });
  });

  it('de-reddens only an observed colour', () => {
    const own = multiplesRow({ comp: 'B', ci: 1.42, photometryVia: 'printed_hip' });
    const inherited = multiplesRow({ comp: 'B', ci: 0.009, photometryVia: 'system_inherited' });
    expect(companionCi(own, mDwarfInfo, 0.31).value).toBeCloseTo(1.42 - 0.31 / R_V, 12);
    expect(companionCi(inherited, mDwarfInfo, 0.31)).toEqual(companionCi(inherited, mDwarfInfo, 0));
  });

  it('derives from spectral info when row.ci is null', () => {
    const sec = multiplesRow({
      comp: 'B', ci: null, photometryVia: 'none',
    });
    const bv = companionCi(sec, mDwarfInfo, 0).value;
    expect(bv).toBeGreaterThan(0.5);
    expect(bv).toBeLessThan(2.0);
  });

  it('falls through to SOLAR_BV_FALLBACK for unparseable spectral info', () => {
    const sec = multiplesRow({
      comp: 'B', ci: 0.009,
      photometryVia: 'system_inherited',
    });
    expect(companionCi(sec, SPECTRAL_UNKNOWN, 0)).toEqual({ value: SOLAR_BV_FALLBACK, via: 'none' });
  });
});

describe('promoteCompanions rows', () => {
  it('gives every multiples row one entry, citing the records its cursor resolved to', () => {
    const anchor = makeStar({ gaiaSourceId: '111', x: 40, y: 0, z: 0, originKey: 'i259:7' });
    const primary = multiplesRow({
      systemId: '00001+0001-AB', comp: 'A', orbitRole: 'primary', gaiaSourceId: '111',
      x_pc: 40, y_pc: 0, z_pc: 0, distPc: 40,
    });
    const secondary = multiplesRow({
      systemId: '00001+0001-AB', comp: 'B', gaiaSourceId: '222', astrometryVia: 'gaia_5p',
      x_pc: 40, y_pc: 0.01, z_pc: 0, distPc: 40,
    });
    const standalone = multiplesRow({ systemId: '00002+0002-_A', comp: 'A', orbitRole: 'standalone' });
    const unresolved = multiplesRow({
      systemId: '00003+0003-AB', comp: 'A', orbitRole: 'primary', gaiaSourceId: '999',
    });
    const { rows } = promote([primary, secondary, standalone, unresolved], [anchor], inputs());
    expect(rows[0].outcome).toEqual({ kind: 'pair-anchor', ownStar: true });
    expect(rows.map((r) => [r.row.comp, r.via, r.outcome.kind, r.anchor, r.systemAnchor])).toEqual([
      ['A', 'primary', 'pair-anchor', 'i259:7', 'i259:7'],
      ['B', 'secondary', 'minted', 'i259:7', 'i259:7'],
      ['A', 'unpaired', 'unpaired', null, null],
      ['A', 'primary', 'primary-unresolved', null, null],
    ]);
  });
});

describe('promoteCompanions build-time de-extinction', () => {
  // Uniform-density cube: A_V accrues along the sightline; avSolToStar
  // gives the exact expected subtraction (no hard-coded magic).
  const grid: DustGrid = {
    gridSize: 4, boundsHalfPc: 100, densityMin: 1e-3,
    logRatio: Math.log(100), avPerDensityPc: 2, voxelSizePc: 50,
    data: new Uint8Array(4 * 4 * 4).fill(200),
  };
  const pos = { x: 40, y: 0, z: 0 };
  const av = avSolToStar(grid, pos.x, pos.y, pos.z);

  // Secondary re-anchored per-component (own gaia_5p) so resolvePosition
  // uses its own xyz — the sightline the integral runs down.
  function promoteAt(
    grid: DustGrid,
    rowOverrides: MultiplesRowOverrides,
  ): { star: NamedStar } & Pick<ReturnType<typeof promote>, 'codes'> {
    const primaryStar = makeStar({ gaiaSourceId: '111', x: 40, y: 0, z: 0 });
    const primaryRow = multiplesRow({
      comp: 'A', orbitRole: 'primary', gaiaSourceId: '111',
      x_pc: 40, y_pc: 0, z_pc: 0, distPc: 40,
    });
    const secondary = multiplesRow({
      gaiaSourceId: '222', astrometryVia: 'gaia_5p',
      x_pc: pos.x, y_pc: pos.y, z_pc: pos.z, distPc: 40,
      ...rowOverrides,
    });
    const { newStars, codes } = promote(
      [primaryRow, secondary], [primaryStar], inputs({ dustGrid: grid }),
    );
    expect(newStars).toHaveLength(1);
    return { star: newStars[0], codes };
  }

  it('de-extincts observed absmag and de-reddens the row’s own ci', () => {
    const observed: MultiplesRowOverrides = {
      photometryVia: 'printed_hip', absmag: 3.0, ci: 0.5, spect: '', dmag: null,
    };
    const { star: withGrid, codes } = promoteAt(grid, observed);
    const { star: noGrid } = promoteAt(TRANSPARENT_DUST, observed);
    expect(noGrid.absmag - withGrid.absmag).toBeCloseTo(av, 6);
    expect(noGrid.ci - withGrid.ci).toBeCloseTo(av / R_V, 6);
    expect(codes['promotion.dust.edenhofer2024.absmag-and-ci']).toBe(1);
  });

  it('leaves intrinsic spectral-derived absmag and Ballesteros ci untouched', () => {
    // Inherited photometry + per-component type → class→M_V absmag and
    // Ballesteros 2012 (/data/papers/index.md#ballesteros2012) ci: both
    // already extinction-free, so no subtraction.
    const intrinsic: MultiplesRowOverrides = {
      photometryVia: 'system_inherited', spectVia: 'simbad',
      spect: 'B8V', dmag: null,
    };
    const { star: withGrid, codes } = promoteAt(grid, intrinsic);
    const { star: noGrid } = promoteAt(TRANSPARENT_DUST, intrinsic);
    expect(withGrid.absmag).toBeCloseTo(noGrid.absmag, 6);
    expect(withGrid.ci).toBeCloseTo(noGrid.ci, 6);
    expect(codes['promotion.dust.edenhofer2024.not-applied']).toBe(1);
  });
});


describe('promoteCompanions', () => {
  // 06451-1643-AB shape: Sirius A in AT-HYG (HIP 32349, gaia missing),
  // Sirius B not in AT-HYG. Promotion path should pick B up.
  const sirius_a_existing: Star = makeStar({
    x: -0.494, y: 2.477, z: -0.758,
    absmag: 1.45, ci: 0.01,
    spectral: { kind: 'mk', letter: 2, subclass: null, lumClass: 2 },
    hip: 32349,
    gaiaSourceId: null,
  });

  function siriusRows(): MultiplesTsvRow[] {
    return [
      multiplesRow({
        systemId: '06451-1643-AB', comp: 'A',
        hip: 32349, gaiaSourceId: null,
        x_pc: -0.494399, y_pc: 2.476801, z_pc: -0.758367, distPc: 2.637,
        absmag: 1.45, ci: 0.01, spect: 'A0mA1Va',
        astrometryVia: 'hip2_long_baseline',
        spectVia: 'simbad',
        orbitRole: 'primary',
        sepArcsec: 11.1, paDeg: 59.0, sepPaEpochJd: 2460311.0,
        dmag: 9.91,
      }),
      multiplesRow({
        systemId: '06451-1643-AB', comp: 'B',
        hip: 32349, gaiaSourceId: '2947050466531873024',
        x_pc: -0.494399, y_pc: 2.476801, z_pc: -0.758367, distPc: 2.637,
        absmag: 1.45, ci: 0.01, spect: 'DA1.9',
        astrometryVia: 'hip2_long_baseline',
        spectVia: 'simbad',
        photometryVia: 'system_inherited',
        orbitRole: 'secondary',
        sepArcsec: 11.1, paDeg: 59.0, sepPaEpochJd: 2460311.0,
        dmag: 9.91,
      }),
    ];
  }

  it('promotes Sirius B with imputed absmag and FLAG_BINARY_COMPANION_ONLY', () => {
    const { newStars, codes } = promote(siriusRows(), [sirius_a_existing], inputs());
    expect(familyTotal(codes, 'minted')).toBe(1);
    expect(familyTotal(codes, 'adopted')).toBe(0);
    expect(newStars).toHaveLength(1);
    const b = newStars[0];
    expect(b.gaiaSourceId).toBe('2947050466531873024');
    expect(b.absmag).toBeCloseTo(11.36, 4);
    // HIP must NOT be inherited — Hipparcos resolved Sirius as one
    // star, so HIP 32349 belongs to A. Sharing it across A and B
    // collapses both records in URL-state's HIP-keyed encoding.
    expect(b.hip).toBeNull();
    expect(b.flags & FLAG_BINARY_COMPANION_ONLY).toBeTruthy();
    expect(b.spectral).toEqual({ kind: 'white-dwarf', wdSubclass: 2 });
    // ci is recomputed from the WD's blackbody temperature rather
    // than inherited from Sirius A. T(DA1.9)=25200 K → the inverse of Ballesteros 2012
    // (/data/papers/index.md#ballesteros2012) eq. 14 ~-0.44; the LUT clamps at lookup, the stored value is uncapped.
    expect(b.ci).toBeLessThan(-0.4);
  });

  it('promoted companion inherits the anchor primary velocity (no-PM synth companion never freezes at v=0)', () => {
    // The load-bearing systemic-velocity guarantee: a promoted companion
    // carries no own PM, so without inheritance it would sit at v=0 and
    // shear from a drifting primary under the epoch-advance.
    const primary = makeStar({
      x: -0.494, y: 2.477, z: -0.758, absmag: 1.45, ci: 0.01,
      spectral: { kind: 'mk', letter: 2, subclass: null, lumClass: 2 }, hip: 32349,
      gaiaSourceId: null,
      motion: moving(1.1e-5, -2.3e-5, 3.7e-6),
    });
    const { newStars } = promote(siriusRows(), [primary], inputs());
    expect(newStars).toHaveLength(1);
    expect(newStars[0].motion)
      .toEqual(primary.motion);
  });

  it('assigns a promoted companion its own positional constellation', () => {
    // Sirius B's placement is sub-arcsec off Sirius, so the positional
    // assignment lands it in the same constellation the anchor is in —
    // without inheriting anything, and so without needing an anchor at all.
    const cma = CONSTELLATIONS.findIndex((c) => c.code.toLowerCase() === 'cma');
    expect(cma).toBeGreaterThanOrEqual(0);
    const primary = makeStar({
      x: -0.494, y: 2.477, z: -0.758, absmag: 1.45, ci: 0.01,
      spectral: { kind: 'mk', letter: 2, subclass: null, lumClass: 2 }, hip: 32349,
      gaiaSourceId: null, conIndex: cma,
    });
    const { newStars, codes } = promote(siriusRows(), [primary], inputs());
    expect(newStars).toHaveLength(1);
    expect(newStars[0].conIndex).toBe(cma);
    expect(codes['promotion.constellation.split-from-anchor']).toBe(0);
  });

  it('renderable-orbit lone pair takes the barycentric systemic blend on both members', () => {
    // Both members already in AT-HYG with their own PM velocities; the pair
    // carries Kepler elements + q, so the systemic pass blends
    // v_sys = (1−q)·v_p + q·v_s and assigns it to both, exactly.
    const q = 0.4;
    const vA = { x: 1e-5, y: 2e-5, z: -3e-5 };
    const vB = { x: 4e-5, y: -1e-5, z: 5e-5 };
    const a = makeStar({
      x: 10, y: 0, z: 0, absmag: 1.0, gaiaSourceId: 'A',
      motion: moving(vA.x, vA.y, vA.z),
    });
    const b = makeStar({
      x: 10.0005, y: 0, z: 0, absmag: 5.0, gaiaSourceId: 'B',
      motion: moving(vB.x, vB.y, vB.z),
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: 'PAIR-AB', comp: 'A', gaiaSourceId: 'A',
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        orbitRole: 'primary',
      }),
      multiplesRow({
        systemId: 'PAIR-AB', comp: 'B', gaiaSourceId: 'B',
        x_pc: 10.0005, y_pc: 0, z_pc: 0, distPc: 10,
        absmag: 5.0, orbitRole: 'secondary',
        pDays: 3000, tJd: 2451545, e: 0.5, aAU: 20, omegaRad: 1.0, q,
        sepArcsec: 5.0, paDeg: 90, sepPaEpochJd: 2451545,
      }),
    ];
    const { codes } = promote(rows, [a, b], inputs());
    expect(familyTotal(codes, 'adopted')).toBe(1); // B already in catalog, not promoted
    const expected = {
      x: (1 - q) * vA.x + q * vB.x,
      y: (1 - q) * vA.y + q * vB.y,
      z: (1 - q) * vA.z + q * vB.z,
    };
    expect(a.motion).toMatchObject({ x: expected.x, y: expected.y, z: expected.z });
    expect(b.motion).toEqual(a.motion);
  });

  // Fomalhaut C's shape. It arrives as CNS5's GJ 13282 — its own record since
  // the primaries began admitting components — sits positionally in Aquarius,
  // and displays a name composed off the anchor, so it is alpha PsA C. The
  // mint path already took the anchor's designation constellation; the
  // already-in-catalog path returned before it could.
  it('gives an existing member the anchor designation constellation it composes against', () => {
    const psa = CONSTELLATIONS.findIndex((c) => c.code.toLowerCase() === 'psa');
    const aqr = CONSTELLATIONS.findIndex((c) => c.code.toLowerCase() === 'aqr');
    const anchor = makeStar({
      x: 10, y: 0, z: 0, absmag: 1.0, gaiaSourceId: 'A',
      conIndex: psa, desigCon: { via: 'iv27a', index: psa },
    });
    const member = makeStar({
      x: 10.0005, y: 0, z: 0, absmag: 9.0, gaiaSourceId: 'C',
      conIndex: aqr, desigCon: NO_DESIGNATION_CON,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: 'FOM-AC', comp: 'A', gaiaSourceId: 'A',
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        orbitRole: 'primary',
      }),
      multiplesRow({
        systemId: 'FOM-AC', comp: 'C', gaiaSourceId: 'C',
        x_pc: 10.0005, y_pc: 0, z_pc: 0, distPc: 10,
        absmag: 9.0, orbitRole: 'secondary',
      }),
    ];
    const { codes } = promote(rows, [anchor, member], inputs());
    expect(familyTotal(codes, 'adopted')).toBe(1);
    expect(codes['promotion.desig-con.from-anchor']).toBe(1);
    expect(member.desigCon).toEqual({ via: 'anchor', index: psa });
    // Positional membership is untouched — the two answer different questions.
    expect(member.conIndex).toBe(aqr);
  });

  it('leaves a member that already answers for its own designation constellation', () => {
    const psa = CONSTELLATIONS.findIndex((c) => c.code.toLowerCase() === 'psa');
    const aqr = CONSTELLATIONS.findIndex((c) => c.code.toLowerCase() === 'aqr');
    const anchor = makeStar({
      x: 10, y: 0, z: 0, absmag: 1.0, gaiaSourceId: 'A',
      conIndex: psa, desigCon: { via: 'iv27a', index: psa },
    });
    const member = makeStar({
      x: 10.0005, y: 0, z: 0, absmag: 9.0, gaiaSourceId: 'C',
      conIndex: aqr, desigCon: { via: 'iv27a', index: aqr },
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: 'FOM-AC', comp: 'A', gaiaSourceId: 'A',
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        orbitRole: 'primary',
      }),
      multiplesRow({
        systemId: 'FOM-AC', comp: 'C', gaiaSourceId: 'C',
        x_pc: 10.0005, y_pc: 0, z_pc: 0, distPc: 10,
        absmag: 9.0, orbitRole: 'secondary',
      }),
    ];
    const { codes } = promote(rows, [anchor, member], inputs());
    expect(codes['promotion.desig-con.from-anchor']).toBe(0);
    expect(member.desigCon).toEqual({ via: 'iv27a', index: aqr });
  });

  it('own-gaia miss + HIP naming a NON-anchor existing record is alreadyInCatalog, not a twin', () => {
    // The G−V magnitude gate can scrub a component's source from its
    // own AT-HYG record while multiples.tsv keeps it on the row
    // (SIMBAD xid). The gaia lookup then misses, but the row's HIP
    // still names that record — promoting would mint a duplicate whose
    // HIP round-trips onto the existing record (06583-3525 C class).
    const anchor = makeStar({
      x: 10, y: 0, z: 0, absmag: 1.0, hip: 111,
      gaiaSourceId: '1000',
    });
    const cExisting = makeStar({
      x: 10.001, y: 0, z: 0, absmag: 4.0, hip: 222, gaiaSourceId: null,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: 'TST2-AC', comp: 'A', hip: 111, gaiaSourceId: '1000',
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        orbitRole: 'primary', sepArcsec: 5.0, paDeg: 90, sepPaEpochJd: 2451545,
      }),
      multiplesRow({
        systemId: 'TST2-AC', comp: 'C', hip: 222, gaiaSourceId: '2000',
        x_pc: 10.001, y_pc: 0, z_pc: 0, distPc: 10,
        absmag: 4.0, photometryVia: 'printed_hip',
        orbitRole: 'secondary', sepArcsec: 5.0, paDeg: 90,
        sepPaEpochJd: 2451545,
      }),
    ];
    const { newStars, codes } = promote(rows, [anchor, cExisting], inputs());
    expect(newStars).toHaveLength(0);
    expect(familyTotal(codes, 'adopted')).toBe(1);
  });

  it('re-homes a blended inner-pair secondary onto its true parent (Castor Ba,Bb → B, not A)', () => {
    // A and B share one blended identifier (Gaia source + HIP), so the
    // Ba,Bb cursor primary resolves onto A. B still gets its own synth
    // record via the AB pair (measured sep → distinct position). The
    // post-pass must land Bb on B, not on the A sibling it first anchored.
    const GA = '900900900';
    const a_existing: Star = makeStar({
      x: 10, y: 0, z: 0, absmag: 2.0, ci: 0.0,
      hip: 500, gaiaSourceId: GA,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: 'TST-AB', comp: 'A', hip: 500, gaiaSourceId: GA,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        orbitRole: 'primary', sepArcsec: 5.0, paDeg: 90, sepPaEpochJd: 2451545,
      }),
      multiplesRow({
        systemId: 'TST-AB', comp: 'B', hip: 500, gaiaSourceId: GA,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        photometryVia: 'system_inherited',
        orbitRole: 'secondary', sepArcsec: 5.0, paDeg: 90, sepPaEpochJd: 2451545, dmag: 1.0,
      }),
      multiplesRow({
        systemId: 'TST-Ba,Bb', comp: 'Ba', hip: 500, gaiaSourceId: GA,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        orbitRole: 'primary', sepArcsec: 0,
        pDays: 2.9, tJd: 2451545, e: 0, aAU: 0.05, omegaRad: 3.14, q: 0.14,
      }),
      multiplesRow({
        systemId: 'TST-Ba,Bb', comp: 'Bb', hip: 500, gaiaSourceId: GA,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        photometryVia: 'system_inherited',
        orbitRole: 'secondary', sepArcsec: 0, dmag: 1.0,
        pDays: 2.9, tJd: 2451545, e: 0, aAU: 0.05, omegaRad: 3.14, q: 0.14,
      }),
    ];
    const { newStars, stats } = promote(rows, [a_existing], inputs());
    const b = newStars.find((s) => s.syntheticId === 'synth-TST-B');
    const bb = newStars.find((s) => s.syntheticId === 'synth-TST-Bb');
    expect(b, 'B promoted').toBeDefined();
    expect(bb, 'Bb promoted').toBeDefined();
    expect(stats.companionRepositionedInnerToParent).toBeGreaterThanOrEqual(1);
    // B is a distinct position from A (measured 5″ sep); Bb sits off B by its orbit.
    expect([b!.x, b!.y, b!.z]).not.toEqual([a_existing.x, a_existing.y, a_existing.z]);
    expect(apartAu(bb!, b!)).toBeCloseTo(0.05, 6);
    expect(apartAu(bb!, a_existing)).toBeGreaterThan(40);
  });

  it('mints a distinct record for a subdivided inner pair (Castor Ca,Cb)', () => {
    // YY Gem shape: the C component promotes from the AC pair as the
    // component-named "Castor C". The Ca,Cb inner pair's primary Ca then
    // resolves onto that "Castor C" record — so composing the Cb secondary
    // off its local anchor doubled the parent letter ("Castor C" + "Cb" →
    // "Castor C Cb"). The canonical comp "Cb" already encodes the full path
    // from the root, so the base must be the bare system-root "Castor".
    const GA_A = '900900900';
    const GA_C = '800800800';
    const castorA: Star = makeStar({
      x: 10, y: 0, z: 0, absmag: 1.6, ci: 0.0,
      hip: 500, gaiaSourceId: GA_A,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: 'CAS-AC', comp: 'A', hip: 500, gaiaSourceId: GA_A,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        orbitRole: 'primary', sepArcsec: 70, paDeg: 160, sepPaEpochJd: 2451545,
      }),
      multiplesRow({
        systemId: 'CAS-AC', comp: 'C', hip: null, gaiaSourceId: GA_C,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        absmag: 9.0, ci: 1.4, spect: 'M0.5Ve', spectVia: 'simbad',
        photometryVia: 'printed_hip', orbitRole: 'secondary',
        sepArcsec: 70, paDeg: 160, sepPaEpochJd: 2451545, dmag: 7.4,
      }),
      multiplesRow({
        systemId: 'CAS-Ca,Cb', comp: 'Ca', hip: null, gaiaSourceId: GA_C,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        absmag: 9.0, orbitRole: 'primary', sepArcsec: 0,
        pDays: 2.9, tJd: 2451545, e: 0, aAU: 0.05, omegaRad: 3.14, q: 0.5,
      }),
      multiplesRow({
        systemId: 'CAS-Ca,Cb', comp: 'Cb', hip: null, gaiaSourceId: GA_C,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        spect: 'M1Ve', spectVia: 'curated',
        photometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 0, dmag: 1.0,
        pDays: 2.9, tJd: 2451545, e: 0, aAU: 0.05, omegaRad: 3.14, q: 0.5,
      }),
    ];
    const { newStars } = promote(rows, [castorA], inputs());
    expect(newStars.map((star) => star.gaiaSourceId ?? star.syntheticId).sort())
      .toEqual([GA_C, 'synth-CAS-Cb']);
  });

  it('blend-splits the combined light of collocated gaia_riello records sharing a source (YY Gem Ca/Cb each fainter than the blend)', () => {
    // Gaia fit ONE 5p source over the sub-arcsec YY Gem pair, so both the
    // outer "Castor C" (from the AC pair) and the inner Cb share source
    // GA_C and each derived the source's COMBINED M_V (8.105). Rendering
    // both at 8.105 makes the system ~2× too bright; the post-pass divides
    // the light so the two components sum back to 8.105.
    const GA_A = '900900900';
    const GA_C = '800800800';
    const COMBINED = 8.105;
    const castorA: Star = makeStar({
      x: 10, y: 0, z: 0, absmag: 1.6, ci: 0.0,
      hip: 500, gaiaSourceId: GA_A,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: 'CAS-AC', comp: 'A', hip: 500, gaiaSourceId: GA_A,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        orbitRole: 'primary', sepArcsec: 70, paDeg: 160, sepPaEpochJd: 2451545,
      }),
      multiplesRow({
        systemId: 'CAS-AC', comp: 'C', hip: null, gaiaSourceId: GA_C,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        absmag: COMBINED, ci: 1.4, spect: 'M0.5Ve', spectVia: 'simbad',
        photometryVia: 'gaia_riello', orbitRole: 'secondary',
        sepArcsec: 70, paDeg: 160, sepPaEpochJd: 2451545, dmag: 7.4,
      }),
      multiplesRow({
        systemId: 'CAS-Ca,Cb', comp: 'Ca', hip: null, gaiaSourceId: GA_C,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        absmag: COMBINED, spect: 'M0.5Ve', spectVia: 'simbad',
        photometryVia: 'gaia_riello', orbitRole: 'primary', sepArcsec: 0,
        pDays: 0.814, tJd: 2451545, e: 0, aAU: 0.017, omegaRad: 3.14, q: 0.5,
      }),
      multiplesRow({
        systemId: 'CAS-Ca,Cb', comp: 'Cb', hip: null, gaiaSourceId: GA_C,
        x_pc: 10, y_pc: 0, z_pc: 0, distPc: 10,
        absmag: COMBINED, spect: 'M0.5Ve', spectVia: 'simbad',
        photometryVia: 'gaia_riello', orbitRole: 'secondary', sepArcsec: 0,
        pDays: 0.814, tJd: 2451545, e: 0, aAU: 0.017, omegaRad: 3.14, q: 0.5,
      }),
    ];
    const { newStars, codes, rewrites } = promote(rows, [castorA], inputs());
    expect(codes['promotion.brightness.blend-split']).toBe(2);
    const c = newStars.find((s) => s.syntheticId === null);
    const cb = newStars.find((s) => s.syntheticId !== null);
    for (const split of [c!, cb!]) {
      const rewrite = rewrites.get(split)!;
      expect(rewrite.sizing.pass).toBe('blend-split');
      expect(rewrite.sizing.radius.rSun).toBe(split.physicalRadius);
      expect(rewrite.brightness).toEqual([]);
    }
    const split = COMBINED + 2.5 * Math.log10(2);
    expect(c!.absmag).toBeCloseTo(split, 4);
    expect(cb!.absmag).toBeCloseTo(split, 4);
    // The two split components sum back to the measured combined light.
    const combined = -2.5 * Math.log10(
      10 ** (-0.4 * c!.absmag) + 10 ** (-0.4 * cb!.absmag),
    );
    expect(combined).toBeCloseTo(COMBINED, 4);
  });

  it('skips secondaries already in the catalog (matched by gaia)', () => {
    const rows = siriusRows();
    // The already-in-catalog Sirius B record carries its own gaia and no
    // HIP (the shared 32349 belongs to A's record — giving it to B would
    // make B the byHip anchor and reclassify the match as an inherited
    // blend instead of a distinct existing record).
    const existing = makeStar({
      gaiaSourceId: '2947050466531873024', absmag: 11.18,
    });
    const { newStars, codes } = promote(rows, [existing, sirius_a_existing], inputs());
    expect(familyTotal(codes, 'minted')).toBe(0);
    expect(familyTotal(codes, 'adopted')).toBe(1);
    expect(newStars).toHaveLength(0);
  });

  it('mints a synthetic identifier for secondaries with no own gaia AND no own hip', () => {
    // Algol-Ab shape: pair-row carries neither gaia nor hip on the
    // secondary. The synthetic-ID fallback (`synth-<wds_id>-<comp>`)
    // makes the promoted record addressable from build-runtime-binaries.
    const rows = siriusRows();
    rows[1].gaiaSourceId = null;
    rows[1].hip = null;
    const { newStars, codes } = promote(rows, [sirius_a_existing], inputs());
    expect(familyTotal(codes, 'minted')).toBe(1);
    expect(codes['promotion.minted.synthetic']).toBe(1);
    expect(newStars).toHaveLength(1);
    const b = newStars[0];
    expect(b.gaiaSourceId).toBeNull();
    expect(b.hip).toBeNull();
    expect(b.syntheticId).toBe('synth-06451-1643-B');
    expect(b.flags & FLAG_BINARY_COMPANION_SYNTHETIC).toBeTruthy();
    expect(b.flags & FLAG_BINARY_COMPANION_ONLY).toBeTruthy();
  });

  it('canonicalises the WDS-truncated bare-digit secondary for the synth ID', () => {
    // Algol Aa1,2: multiples.tsv emits primary comp="Aa1", secondary
    // comp="2". The canonical WDS form is "Aa2"; both the synth key
    // and the proper name must reflect that — otherwise the user-
    // visible name reads "Algol 2" instead of "Algol Aa2".
    const rows = [
      multiplesRow({
        systemId: '03082+4057-Aa1,2', comp: 'Aa1',
        hip: 14576, gaiaSourceId: null,
        x_pc: 14.189408, y_pc: 15.238769, z_pc: 18.072089, distPc: 27.571,
        absmag: -0.112, ci: -0.003, spect: 'B8V',
        astrometryVia: 'hip2_long_baseline', spectVia: 'simbad_source_shared',
        photometryVia: 'printed_hip', orbitRole: 'primary',
        sepArcsec: 0.0, paDeg: 43.0, sepPaEpochJd: 2455197.5,
      }),
      multiplesRow({
        systemId: '03082+4057-Aa1,2', comp: '2',
        hip: null, gaiaSourceId: null,
        x_pc: 14.189411, y_pc: 15.238771, z_pc: 18.072092, distPc: 27.571,
        absmag: -0.112, ci: -0.003, spect: 'B8V',
        astrometryVia: 'system_inherited', spectVia: 'simbad_source_shared',
        photometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 0.0, paDeg: 43.0, sepPaEpochJd: 2455197.5,
        ...ORBIT_ELEMENTS,
      }),
    ];
    const algolPrimary = makeStar({
      x: 14.189408, y: 15.238769, z: 18.072089,
      absmag: -0.112, hip: 14576,
    });
    const { newStars, codes } = promote(rows, [algolPrimary], inputs());
    expect(codes['promotion.minted.synthetic']).toBe(1);
    expect(newStars).toHaveLength(1);
    const aa2 = newStars[0];
    expect(aa2.syntheticId).toBe('synth-03082+4057-Aa2');
  });

  it('promotes a no-gaia secondary whose HIP was inherited from the primary and mints a synthetic ID', () => {
    const rows = siriusRows();
    rows[1].gaiaSourceId = null;       // strip B's distinct gaia
    rows[1].hip = 32349;               // still shares primary's HIP
    rows[1].astrometryVia = 'system_inherited';
    const { newStars, codes } = promote(rows, [sirius_a_existing], inputs());
    expect(familyTotal(codes, 'adopted')).toBe(0);
    expect(familyTotal(codes, 'minted')).toBe(1);
    expect(codes['promotion.minted.synthetic']).toBe(1);
    expect(newStars).toHaveLength(1);
    const b = newStars[0];
    // The HIP-inheritance gate strips the inherited HIP so the promoted
    // record doesn't collide with the primary in HIP lookups; the synth
    // ID is what the runtime resolver uses instead.
    expect(b.hip).toBeNull();
    expect(b.gaiaSourceId).toBeNull();
    expect(b.syntheticId).toBe('synth-06451-1643-B');
    expect(b.flags & FLAG_BINARY_COMPANION_SYNTHETIC).toBeTruthy();
  });

  it('promotes a secondary sharing the PRIMARY\'s gaia (blended photocentre)', () => {
    // HD 209942, HIP 12638, HIP 7869: Gaia fits one source to the blended pair.
    const primaryWithGaia = makeStar({
      x: -0.494, y: 2.477, z: -0.758,
      absmag: 1.45, hip: 32349,
      gaiaSourceId: '555000111',
    });
    const rows = siriusRows();
    rows[0].gaiaSourceId = '555000111';
    rows[1].gaiaSourceId = '555000111';
    rows[1].hip = null;
    const { newStars, codes } = promote(rows, [primaryWithGaia], inputs());
    expect(familyTotal(codes, 'adopted')).toBe(0);
    expect(familyTotal(codes, 'minted')).toBe(1);
    expect(codes['promotion.minted.synthetic']).toBe(1);
    const b = newStars[0];
    expect(b.gaiaSourceId).toBeNull();
    expect(b.hip).toBeNull();
    expect(b.syntheticId).toBe('synth-06451-1643-B');
    expect(b.flags & FLAG_BINARY_COMPANION_SYNTHETIC).toBeTruthy();
  });

  it('still reports alreadyInCatalog when the row\'s gaia matches a NON-primary record', () => {
    // Discriminator for the inherited-Gaia escape: it only fires when
    // the row's gaia IS the anchor primary's. A different record's
    // gaia is a genuine already-in-catalog hit.
    const otherStar: Star = makeStar({ gaiaSourceId: '777', absmag: 5.0 });
    const rows = siriusRows();
    rows[1].gaiaSourceId = '777';
    const { codes } = promote(rows, [sirius_a_existing, otherStar], inputs());
    expect(familyTotal(codes, 'adopted')).toBe(1);
    expect(familyTotal(codes, 'minted')).toBe(0);
  });

  it('still reports alreadyInCatalog for a no-gaia row whose HIP matches a NON-primary AT-HYG record', () => {
    // Discriminator for the inherited-HIP escape: it only fires when the
    // matched catalog row IS the cursor primary. If the secondary's HIP
    // matches some other AT-HYG record entirely (in practice: a SIMBAD
    // cross-ID quirk), the match is a real "already in catalog" hit.
    const otherStar: Star = makeStar({
      gaiaSourceId: null, hip: 99999, absmag: 5.0,
    });
    const rows = siriusRows();
    rows[1].gaiaSourceId = null;
    rows[1].hip = 99999;  // matches `otherStar`, NOT Sirius A
    const { codes } = promote(rows, [sirius_a_existing, otherStar], inputs());
    expect(familyTotal(codes, 'adopted')).toBe(1);
    expect(familyTotal(codes, 'minted')).toBe(0);
  });

  it('drops secondaries with no absmag path (no own absmag, no Δmag)', () => {
    const rows = siriusRows();
    rows[1].absmag = null;
    rows[1].dmag = null;
    // Primary's absmag is 1.45 (inherited), so the secondary's null
    // absmag can't ride the inheritance shortcut either.
    rows[0].absmag = null;
    const { codes } = promote(rows, [sirius_a_existing], inputs());
    expect(codes['promotion.dropped.no-absmag']).toBe(1);
    expect(familyTotal(codes, 'minted')).toBe(0);
  });

  it('projects secondary position from sep+PA when astrometry is system_inherited', () => {
    const rows = siriusRows();
    rows[1].astrometryVia = 'system_inherited';
    const { newStars } = promote(rows, [sirius_a_existing], inputs());
    expect(newStars).toHaveLength(1);
    // Tangent-plane offset of 11.1″ at 2.637 pc ≈ 1.42e-4 pc. Companion
    // sits within that of the primary.
    const b = newStars[0];
    const dx = b.x - sirius_a_existing.x;
    const dy = b.y - sirius_a_existing.y;
    const dz = b.z - sirius_a_existing.z;
    const sep = Math.sqrt(dx * dx + dy * dy + dz * dz);
    expect(sep).toBeGreaterThan(0);
    expect(sep).toBeLessThan(1e-3);
  });

  it("anchors the tangent projection on the EXISTING catalog star, not the multiples.tsv primary row", () => {
    // Pipeline-precision gap: AT-HYG truncates xyz to ~3 sig figs
    // (-0.494, 2.477, -0.758), the binaries pipeline keeps 6 from
    // HIP2 (-0.494399, 2.476801, -0.758367). Their delta (~100 AU
    // for Sirius) must NOT leak into the companion's offset from the
    // existing primary record.
    const rows = siriusRows();
    expect(rows[0].x_pc).toBe(-0.494399);  // multiples.tsv primary
    expect(sirius_a_existing.x).toBeCloseTo(-0.494, 3);  // catalog primary
    const { newStars } = promote(rows, [sirius_a_existing], inputs());
    expect(newStars).toHaveLength(1);
    const b = newStars[0];
    // Sep+PA at 11.1″ × 2.637 pc / 206265 ≈ 1.42e-4 pc ≈ 29 AU. The
    // companion must land within ~one sep_arcsec of the primary's
    // CATALOG xyz, not anywhere near the pipeline-precision gap.
    const dx = b.x - sirius_a_existing.x;
    const dy = b.y - sirius_a_existing.y;
    const dz = b.z - sirius_a_existing.z;
    const sep = Math.sqrt(dx * dx + dy * dy + dz * dz);
    expect(sep).toBeLessThan(2e-4);
    // And distinctly NOT at the multiples.tsv primary row's xyz —
    // would be the case if we'd anchored on the wrong source.
    const dxRow = b.x - rows[0].x_pc!;
    expect(Math.abs(dxRow)).toBeGreaterThan(1e-5);
  });

  it('projects from sep+PA when the secondary xyz differs from primary only by Stage 3 float residue (HIP-only-system case)', () => {
    // Algol Aa,Ab shape: primary route is hip2_long_baseline, secondary
    // route is system_inherited. Both anchor on the same place, but
    // different float paths through Stage 3 leave a µpc-scale residue
    // (here ~3 µpc on x, ~2 µpc on y, ~3 µpc on z → ~5 µpc total ≈ 1
    // mAU). Strict-equality collocation detection misses this and the
    // secondary lands at multiples.tsv xyz while the catalog primary
    // stays at AT-HYG-truncated xyz → ~100 AU gap.
    const algolPrimary = makeStar({
      // AT-HYG-truncated catalog xyz (Stage 3 vs catalog can also drift):
      x: 14.18941, y: 15.23877, z: 18.07209,
      absmag: -0.112, hip: 14576,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: '03082+4057-Aa,Ab', comp: 'Aa',
        hip: 14576, gaiaSourceId: null,
        x_pc: 14.189408, y_pc: 15.238769, z_pc: 18.072089, distPc: 27.571,
        absmag: -0.112, ci: -0.003, spect: 'B8V',
        astrometryVia: 'hip2_long_baseline', spectVia: 'simbad_source_shared',
        photometryVia: 'printed_hip', orbitRole: 'primary',
        sepArcsec: 0.1, paDeg: 304.0, sepPaEpochJd: 2455197.5,
        dmag: 2.48,
      }),
      multiplesRow({
        systemId: '03082+4057-Aa,Ab', comp: 'Ab',
        hip: null, gaiaSourceId: null,
        // 3 µpc, 2 µpc, 3 µpc deltas — far below 10 AU tolerance,
        // far above strict equality.
        x_pc: 14.189411, y_pc: 15.238771, z_pc: 18.072092, distPc: 27.571,
        absmag: -0.112, ci: -0.003, spect: 'B8V',
        astrometryVia: 'system_inherited', spectVia: 'simbad_source_shared',
        photometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 0.1, paDeg: 304.0, sepPaEpochJd: 2455197.5,
        dmag: 2.48,
      }),
    ];
    const { newStars, codes } = promote(rows, [algolPrimary], inputs());
    expect(codes['promotion.minted.synthetic']).toBe(1);
    expect(newStars).toHaveLength(1);
    const ab = newStars[0];
    // Tangent projection from CATALOG anchor at 0.1″ × 27.571 pc /
    // 206264.8 ≈ 1.34e-5 pc ≈ 2.76 AU. Without the tolerance fix Ab
    // would land at multiples.tsv xyz, which is offset from the catalog
    // anchor by max(|dx|=2e-6, |dy|=2e-6, |dz|=2e-6) ~ several mAU plus
    // the catalog truncation delta (~µpc here, can be O(0.1 pc) at
    // wider precision gaps) — neither matches the published 2.76 AU.
    const dx = ab.x - algolPrimary.x;
    const dy = ab.y - algolPrimary.y;
    const dz = ab.z - algolPrimary.z;
    const sepPc = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const sepAu = sepPc * 206264.80624709636;
    expect(sepAu).toBeGreaterThan(2.5);
    expect(sepAu).toBeLessThan(3.0);
  });

  it('honours own per-component astrometry when xyz delta exceeds the collocation tolerance', () => {
    // Hypothetical resolved-Gaia secondary that has its OWN per-component
    // fit ~50 AU from the primary anchor. The collocation tolerance must
    // NOT catch this — the row's own xyz is the authoritative position.
    const primaryRow = multiplesRow({
      orbitRole: 'primary', comp: 'A',
      hip: 32349, gaiaSourceId: null,
      x_pc: 0, y_pc: 0, z_pc: 2.637, distPc: 2.637,
      absmag: 1.45,
      astrometryVia: 'gaia_5p',
    });
    const secondaryRow = multiplesRow({
      orbitRole: 'secondary', comp: 'B',
      hip: null, gaiaSourceId: '999',
      // 50 AU from primary on z → above the 10 AU tolerance, should win.
      x_pc: 0, y_pc: 0, z_pc: 2.637 + 50 / 206264.80624709636,
      distPc: 2.637, absmag: 11.5, ci: 0.0, spect: 'M5V',
      astrometryVia: 'gaia_5p',
      photometryVia: 'printed_hip',
    });
    const existing = makeStar({
      x: 0, y: 0, z: 2.637, absmag: 1.45, hip: 32349,
    });
    const { newStars } = promote([primaryRow, secondaryRow], [existing], inputs());
    expect(newStars).toHaveLength(1);
    // Companion takes its own z (own-astrometry branch), not sep+PA from
    // primary anchor.
    expect(newStars[0].z).toBeCloseTo(2.637 + 50 / 206264.80624709636, 8);
  });

  it('projects from sep+PA when the secondary shares xyz with the primary (shared-HIP case)', () => {
    // Sirius A and B both list HIP 32349, so Stage 3 of the binary
    // pipeline emits identical xyz on both rows even though
    // astrometry_via reads hip2_long_baseline. Without the
    // collocation detection the companion lands on top of the primary
    // and the renderer sees both at the same screen pixel.
    const rows = siriusRows();
    expect(rows[0].astrometryVia).toBe('hip2_long_baseline');
    expect(rows[1].astrometryVia).toBe('hip2_long_baseline');
    expect(rows[1].x_pc).toBe(rows[0].x_pc);
    const { newStars } = promote(rows, [sirius_a_existing], inputs());
    expect(newStars).toHaveLength(1);
    const b = newStars[0];
    const dx = b.x - sirius_a_existing.x;
    const dy = b.y - sirius_a_existing.y;
    const dz = b.z - sirius_a_existing.z;
    const sep = Math.sqrt(dx * dx + dy * dy + dz * dz);
    expect(sep).toBeGreaterThan(0);
    expect(sep).toBeLessThan(1e-3);
  });

  it('drops a system_inherited secondary when sep+PA are unmeasured (null)', () => {
    // Spica-shape: an unmeasured pair carries null sep/pa (Stage 6 now
    // emits None for WDS's -1 sentinel — parse-boundary translation). The
    // sep+PA tangent branch has nothing to project, so the row drops.
    const rows = siriusRows();
    rows[1].astrometryVia = 'system_inherited';
    rows[1].sepArcsec = null;
    rows[1].paDeg = null;
    const { codes } = promote(rows, [sirius_a_existing], inputs());
    expect(codes['promotion.dropped.no-position']).toBe(1);
    expect(familyTotal(codes, 'minted')).toBe(0);
  });

  it('drops a secondary when astrometry is system_inherited but sep+PA are missing', () => {
    const rows = siriusRows();
    rows[1].astrometryVia = 'system_inherited';
    rows[1].sepArcsec = null;
    rows[1].paDeg = null;
    const { codes } = promote(rows, [sirius_a_existing], inputs());
    expect(codes['promotion.dropped.no-position']).toBe(1);
    expect(familyTotal(codes, 'minted')).toBe(0);
  });

  it('drops a tangent-projected secondary beyond the tidal limit (ρ·d > 1 pc)', () => {
    // SHY 476 BC class: a far primary (1500 pc) with an unresolved
    // secondary 300″ away projects to 300″ × 1500 pc ≈ 2.2 pc — past the
    // Galactic tidal-disruption limit, so the fabricated companion can't
    // be bound. Stage 5's parallax gate can't catch it (the secondary
    // has no parallax); the promotion projected-separation gate does.
    const farPrimary = makeStar({
      x: 1500, y: 0, z: 0, absmag: 1.0, hip: 700700, gaiaSourceId: null,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: '05359+3530-BC', comp: 'B', hip: 700700,
        x_pc: 1500, y_pc: 0, z_pc: 0, distPc: 1500, absmag: 1.0,
        astrometryVia: 'gaia_5p', orbitRole: 'primary',
        sepArcsec: 300.0, paDeg: 90.0, dmag: 2.5,
      }),
      multiplesRow({
        systemId: '05359+3530-BC', comp: 'C', hip: null,
        x_pc: 1500, y_pc: 0, z_pc: 0, distPc: 1500, absmag: null,
        astrometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 300.0, paDeg: 90.0, dmag: 2.5,
      }),
    ];
    const { newStars, codes } = promote(rows, [farPrimary], inputs());
    expect(codes['promotion.dropped.beyond-tidal-limit']).toBe(1);
    expect(familyTotal(codes, 'minted')).toBe(0);
    expect(newStars).toHaveLength(0);
  });

  it('promotes the same wide secondary when the primary is nearby (ρ·d within limit)', () => {
    // Identical 300″ separation at 2.637 pc projects to ~0.004 pc — the
    // gate is distance-dependent physics, not a bare arcsec cutoff.
    const nearPrimary = makeStar({
      x: 0, y: 0, z: 2.637, absmag: 1.0, hip: 700701, gaiaSourceId: null,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: 'TEST-AB', comp: 'A', hip: 700701,
        x_pc: 0, y_pc: 0, z_pc: 2.637, distPc: 2.637, absmag: 1.0,
        astrometryVia: 'gaia_5p', orbitRole: 'primary',
        sepArcsec: 300.0, paDeg: 90.0, dmag: 2.5,
      }),
      multiplesRow({
        systemId: 'TEST-AB', comp: 'B', hip: null,
        x_pc: 0, y_pc: 0, z_pc: 2.637, distPc: 2.637, absmag: null,
        astrometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 300.0, paDeg: 90.0, dmag: 2.5,
      }),
    ];
    const { codes } = promote(rows, [nearPrimary], inputs());
    expect(codes['promotion.dropped.beyond-tidal-limit']).toBe(0);
    expect(familyTotal(codes, 'minted')).toBe(1);
  });

  it('drops a sep-0.000 secondary with no renderable orbit (ξ UMa Bb class)', () => {
    // Sub-resolution spectroscopic pair with NO orbital elements:
    // nothing can ever separate the collocated record from its anchor,
    // and its light is already in the anchor's blend photometry —
    // promoting it renders a duplicate star inside the primary's disc.
    const rows = siriusRows();
    rows[1].astrometryVia = 'system_inherited';
    rows[1].sepArcsec = 0.0;
    rows[1].paDeg = 75.0;
    const { codes } = promote(rows, [sirius_a_existing], inputs());
    expect(codes['promotion.dropped.no-position']).toBe(1);
    expect(familyTotal(codes, 'minted')).toBe(0);
  });

  it.each([['a sep-0.000', 0, 43], ['an unmeasured-sep', null, null]] as const)('places %s ORBITAL secondary off the anchor by its orbit', (_, sepArcsec, paDeg) => {
    const rows = siriusRows();
    rows[1].astrometryVia = 'system_inherited';
    Object.assign(rows[1], ORBIT_ELEMENTS, { sepArcsec, paDeg, sepPaEpochJd: null });
    const { newStars, codes } = promote(rows, [sirius_a_existing], inputs());
    expect(familyTotal(codes, 'minted')).toBe(1);
    expect(codes['promotion.place.orbit']).toBe(1);
    const elements = { P: ORBIT_ELEMENTS.pDays, T: ORBIT_ELEMENTS.tJd, e: ORBIT_ELEMENTS.e, a: ORBIT_ELEMENTS.aAU, i: 0, omega: 0, Omega: 0, q: 0.5 };
    expect(apartAu(newStars[0], sirius_a_existing)).toBeCloseTo(evaluateOrbitSeparationAU(elements, J2000_JD), 6);
  });

  it('drops a pair-row primary with no compound proxy and no independent astrometry (Alsephina C class)', () => {
    // δ Vel C carries its own gaia_source_id but the binaries pipeline
    // only re-anchored it to the system position (system_inherited), and
    // the WDS root has no unresolved-compound sibling containing "C" to
    // borrow an A→C sep+PA from. With neither an independent per-component
    // fit nor a compound proxy, collocating C on the anchor bakes a false
    // coincident star inside δ Vel A's disc — no anchor→C orbital pair
    // exists to animate it away at runtime. Drop instead.
    const alsephina: Star = makeStar({
      gaiaSourceId: null, hip: 42913,
      absmag: -0.033,
      x: -9.394045, y: 10.739872, z: -20.158656,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: '08447-5443-AB', comp: 'A',
        gaiaSourceId: null, hip: 42913,
        x_pc: -9.394045, y_pc: 10.739872, z_pc: -20.158656, distPc: 24.697,
        absmag: -0.033,
        astrometryVia: 'hip2_long_baseline', orbitRole: 'primary',
        sepArcsec: 1.1, paDeg: 185.0, sepPaEpochJd: 2459945.75, dmag: 3.58,
      }),
      multiplesRow({
        systemId: '08447-5443-CD', comp: 'C',
        gaiaSourceId: '5317053587002655872', hip: null,
        x_pc: -9.394045, y_pc: 10.739872, z_pc: -20.158656, distPc: 24.697,
        absmag: 2.467, ci: 0.77, spect: 'G8',
        photometryVia: 'none',
        astrometryVia: 'system_inherited', orbitRole: 'primary',
        sepArcsec: 5.6, paDeg: 86.0, sepPaEpochJd: 2457023.75, dmag: 2.5,
      }),
    ];
    const { newStars, codes } = promote(rows, [alsephina], inputs());
    expect(codes['promotion.dropped.collocated-primary']).toBe(1);
    expect(familyTotal(codes, 'minted')).toBe(0);
    expect(newStars.find(s => s.gaiaSourceId === '5317053587002655872'))
      .toBeUndefined();
  });

  it('places a pair-row primary at its own per-component gaia_5p astrometry when available', () => {
    // When Stage 3 gave the pair-row primary a real independent fit (own
    // gaia_5p whose xyz is re-anchored per-component), its own position
    // wins over both the compound-proxy projection and the drop path.
    const anchor: Star = makeStar({
      gaiaSourceId: 'g_anchor_a', hip: 12345,
      absmag: 4.0,
      x: 10.0, y: 0.0, z: 0.0,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: 'test-0000-AB', comp: 'A',
        gaiaSourceId: 'g_anchor_a', hip: 12345,
        x_pc: 10.0, y_pc: 0.0, z_pc: 0.0, distPc: 10.0,
        absmag: 4.0,
        astrometryVia: 'gaia_5p', orbitRole: 'primary',
        sepArcsec: 2.0, paDeg: 45.0, sepPaEpochJd: 2460000.0, dmag: 1.0,
      }),
      multiplesRow({
        systemId: 'test-0000-CD', comp: 'C',
        gaiaSourceId: 'g_pair_c', hip: null,
        x_pc: 10.001, y_pc: 0.0005, z_pc: 0.0, distPc: 10.001,
        absmag: 6.0, ci: 0.9, spect: 'K3V',
        photometryVia: 'printed_hip',
        astrometryVia: 'gaia_5p', orbitRole: 'primary',
        sepArcsec: 3.0, paDeg: 90.0, sepPaEpochJd: 2460000.0, dmag: 2.0,
      }),
    ];
    const { newStars, codes } = promote(rows, [anchor], inputs());
    expect(familyTotal(codes, 'minted')).toBe(1);
    expect(codes['promotion.dropped.collocated-primary']).toBe(0);
    const c = newStars.find(s => s.gaiaSourceId === 'g_pair_c');
    expect(c, 'C promoted at own astrometry').toBeDefined();
    if (!c) return;
    expect(c.x).toBeCloseTo(10.001, 6);
    expect(c.y).toBeCloseTo(0.0005, 6);
    expect(c.z).toBeCloseTo(0.0, 6);
  });

  // δ Vel CD sub-pair: C has no parallax and no offset from A, so it can't
  // promote and D's cursor anchor is null and every system-level property must climb to the WDS-root system
  // primary A ("Alsephina", HIP 42913).
  function alsephinaCDRows(cVia: 'gaia_2p' | 'system_inherited' = 'gaia_2p'): MultiplesTsvRow[] {
    return [
      multiplesRow({
        systemId: '08447-5443-AB', comp: 'A',
        gaiaSourceId: null, hip: 42913,
        x_pc: -9.394045, y_pc: 10.739872, z_pc: -20.158656, distPc: 24.697,
        absmag: -0.033,
        astrometryVia: 'hip2_long_baseline', orbitRole: 'primary',
      }),
      multiplesRow({
        systemId: '08447-5443-CD', comp: 'C',
        gaiaSourceId: '5317053587002655872', hip: null,
        x_pc: -9.394045, y_pc: 10.739872, z_pc: -20.158656, distPc: 24.697,
        absmag: 2.467, ci: 0.77, spect: 'G8',
        photometryVia: 'none', astrometryVia: cVia,
        orbitRole: 'primary',
      }),
      multiplesRow({
        systemId: '08447-5443-CD', comp: 'D',
        gaiaSourceId: '5317053587001807104', hip: null,
        x_pc: -9.394045, y_pc: 10.739872, z_pc: -20.158656, distPc: 24.697,
        absmag: 5.90, ci: 0.845, spect: 'K0',
        photometryVia: 'none', astrometryVia: 'system_inherited',
        orbitRole: 'secondary',
        sepArcsec: 6.0, paDeg: 100.0, sepPaEpochJd: 2457023.75, dmag: 3.4,
      }),
    ];
  }

  it('mints a pair-row primary of another system as a star of its own, on its own motion, and keeps each system\'s orbit pairs apart (20399+1115 C)', () => {
    const orbit = { ...ORBIT_ELEMENTS, orbitVia: 'orb6' as const, aVia: 'catalog' as const };
    const at = (systemId: string, comp: string, hip: number | null, gaiaSourceId: string | null, distPc: number, orbitRole: 'primary' | 'secondary') => multiplesRow({
      systemId, comp, hip, gaiaSourceId, distPc, orbitRole, x_pc: distPc, y_pc: 0, z_pc: 0, absmag: 5, astrometryVia: 'gaia_5p', photometryVia: 'gaia_riello', sepArcsec: 0.2, paDeg: 10, ...orbit,
    });
    const rows = [
      at('20399+1115-Aa,Ab', 'Aa', 1, 'gA', 34, 'primary'), at('20399+1115-Aa,Ab', 'Ab', null, 'gAb', 34, 'secondary'),
      at('20399+1115-AB', 'A', 1, 'gA', 34, 'primary'), at('20399+1115-AB', 'B', null, 'gB', 34, 'secondary'),
      at('20399+1115-CD', 'C', null, 'gC', 39.6, 'primary'), at('20399+1115-CD', 'D', null, 'gD', 39.6, 'secondary'),
    ];
    const a = makeStar({ hip: 1, gaiaSourceId: 'gA', x: 34, y: 0, z: 0, motion: moving(1) });
    const { newStars } = promote(rows, [a], inputs({
      ownMotion: ({ sourceId }) => ({ motion: moving(sourceId === 'gC' || sourceId === 'gD' ? 2 : 9), via: 'gaia_pm', evidence: [] }),
    }));
    const motionOf = (id: string) => newStars.find((s) => s.gaiaSourceId === id)?.motion.x;
    expect(['gAb', 'gB', 'gC', 'gD'].map(motionOf)).toEqual([1, 1, 2, 2]);
  });

  it('gives a pair outside the anchor\'s system no anchor: B is not placed, and C keeps its own name (02193-0259)', () => {
    const at = (systemId: string, comp: string, over: Parameters<typeof multiplesRow>[0]) => multiplesRow({ systemId, comp, anchorComp: 'A', ...over });
    const offset = (sepArcsec: number) => ({ kind: 'offset' as const, offset: { eastArcsec: sepArcsec, northArcsec: 0 } });
    const rows = (bDistPc: number | null) => [
      at('02193-0259-AH', 'A', { hip: 10826, orbitRole: 'primary', x_pc: 91.7, y_pc: 0, z_pc: 0, distPc: 91.7, astrometryVia: 'hip2_long_baseline', anchorOffset: { kind: 'origin' } }),
      at('02193-0259-AH', 'H', { orbitRole: 'secondary', x_pc: 91.7, y_pc: 0, z_pc: 0, distPc: 91.7, astrometryVia: 'system_inherited', sepArcsec: 0.4, paDeg: 10, magSec: 11, anchorOffset: offset(0.4) }),
      at('02193-0259-BC', 'B', { orbitRole: 'primary', distPc: bDistPc, astrometryVia: 'unresolved', magPri: 14, anchorOffset: offset(71.5) }),
      at('02193-0259-BC', 'C', {
        gaiaSourceId: '2493390452775179776', orbitRole: 'secondary', x_pc: 745, y_pc: 0.4, z_pc: 0, distPc: 745, absmag: -0.5, photometryVia: 'gaia_riello',
        astrometryVia: 'gaia_5p', sepArcsec: 50.3, paDeg: 90, anchorOffset: offset(121.8),
      }),
    ];
    const mira = makeStar({ hip: 10826, gaiaSourceId: null, absmag: 1.7, x: 91.7, y: 0, z: 0 });
    const hd14411 = makeStar({ gaiaSourceId: '2493390452775179776', hd: 14411, absmag: -0.5, x: 745, y: 0.4, z: 0 });
    const outside = promote(rows(null), [mira, hd14411], inputs());
    expect([outside.codes['promotion.place.root-offset'], outside.newStars.filter((s) => s.syntheticId?.endsWith('-B')).length]).toEqual([0, 0]);
    expect(outside.codes['promotion.desig-con.from-anchor']).toBe(0);
    expect(promote(rows(91.7), [mira, hd14411], inputs()).codes['promotion.place.root-offset']).toBe(1);
  });

  it('places a sub-pair secondary off its uncatalogued primary\'s own place, never off one lent it (Alsephina D)', () => {
    const alsephina: Star = makeStar({
      gaiaSourceId: null, hip: 42913,
      absmag: -0.033,
      x: -9.394045, y: 10.739872, z: -20.158656,
    });
    const measured = promote(alsephinaCDRows(), [alsephina], inputs());
    expect(measured.codes['promotion.dropped.collocated-primary']).toBe(1);
    expect(measured.codes['promotion.place.wds-pair']).toBe(1);
    expect(measured.newStars.map((s) => s.gaiaSourceId)).toEqual(['5317053587001807104']);
    const lent = promote(alsephinaCDRows('system_inherited'), [alsephina], inputs());
    expect(lent.codes['promotion.dropped.no-measured-place']).toBe(1);
    expect(lent.newStars).toEqual([]);
  });

  it('places a pair off the primary another row mints, in either file order, not the system anchor (00093+5324 CD)', () => {
    const a = makeStar({ gaiaSourceId: 'gA', x: 100, y: 0, z: 0, absmag: 1 });
    const at = { x_pc: 100, y_pc: 0, z_pc: 0, distPc: 100 };
    const root = '00093+5324';
    const rows = [
      multiplesRow({ systemId: `${root}-AC`, comp: 'A', orbitRole: 'primary', gaiaSourceId: 'gA', ...at }),
      multiplesRow({ systemId: `${root}-AC`, comp: 'C', astrometryVia: 'system_inherited', sepArcsec: 173.3, paDeg: 90, sepPaEpochJd: 2457023.75, dmag: 1, ...at }),
      multiplesRow({ systemId: `${root}-CD`, comp: 'C', orbitRole: 'primary', astrometryVia: 'system_inherited', ...at }),
      multiplesRow({ systemId: `${root}-CD`, comp: 'D', astrometryVia: 'system_inherited', sepArcsec: 10, paDeg: 0, sepPaEpochJd: 2457023.75, dmag: 1, ...at }),
    ];
    for (const order of [rows, [...rows].reverse()]) {
      const { newStars, codes } = promote(order, [a], inputs());
      expect(codes['promotion.pair-anchor.own-star']).toBe(2);
      expect(newStars).toHaveLength(2);
      expect(apartAu(newStars[1], newStars[0])).toBeCloseTo(1000, 0);
    }
  });

  it('inherits velocity from the WDS-root system primary when the local anchor is uncatalogued (Alsephina D)', () => {
    // anchorStar is null (C never promotes), so the inherited velocity falls
    // back to systemAnchorStar = A. Without the fallback D ships zero
    // velocity — shearing off the system under the epoch-advance pass.
    const vel = CONSTELLATIONS.findIndex((c) => c.code.toLowerCase() === 'vel');
    expect(vel).toBeGreaterThanOrEqual(0);
    const alsephina: Star = makeStar({
      gaiaSourceId: null, hip: 42913,
      absmag: -0.033,
      x: -9.394045, y: 10.739872, z: -20.158656,
      conIndex: vel, motion: moving(0.011, -0.022, 0.033),
    });
    const { newStars, codes } = promote(
      alsephinaCDRows(), [alsephina], inputs());
    const d = newStars.find((s) => s.gaiaSourceId === '5317053587001807104');
    expect(d, 'D promoted').toBeDefined();
    expect(d?.conIndex).toBe(vel);
    expect(d?.motion)
      .toEqual(alsephina.motion);
    expect(codes['promotion.constellation.split-from-anchor']).toBe(0);
  });

  it('takes its own measured motion where there is no anchor to inherit one from', () => {
    const velocity = { x: 0.01, y: 0.02, z: 0.03 };
    const asked: string[] = [];
    const { newStars, codes } = promote(alsephinaCDRows(), [], inputs({
      ownMotion: ({ sourceId }, distPc) => { asked.push(`${sourceId} ${distPc.toFixed(2)}`); return { motion: { kind: 'measured', ...velocity }, via: 'gaia_pm', evidence: [] }; },
    }));
    const d = newStars.find((s) => s.gaiaSourceId === '5317053587001807104')!;
    expect(d.motion).toMatchObject(velocity);
    expect(asked).toEqual(['5317053587001807104 24.70']);
    expect(codes['promotion.motion.own']).toBe(1);
  });

  it('places a companion off its parent component\'s standalone record, and takes its motion: Gl 863.1 Ab off HIP 111293', () => {
    const at = { x_pc: 11.978434, y_pc: -4.779682, z_pc: 17.618115, distPc: 21.834061 };
    const rows = [
      multiplesRow({ systemId: '22329+5348-Aa,Ab', comp: 'Aa', orbitRole: 'primary', gaiaSourceId: '2003261399291679104', astrometryVia: 'system_inherited', ...at }),
      multiplesRow({
        systemId: '22329+5348-Aa,Ab', comp: 'Ab', gaiaSourceId: '2003261399275540480', astrometryVia: 'system_inherited', ...at,
        sepArcsec: 0.3, paDeg: 285, sepPaEpochJd: 2459215.25,
      }),
      multiplesRow({ systemId: '22329+5348-_A', comp: 'A', orbitRole: 'standalone', hip: 111293, astrometryVia: 'simbad', ...at }),
    ];
    const hip = makeStar({ hip: 111293, x: at.x_pc, y: at.y_pc, z: at.z_pc, motion: moving(1e-4, 2e-5, -3e-5), originKey: 'i259:300113' });
    const { newStars, codes } = promote(rows, [hip], inputs());
    expect(newStars).toHaveLength(1);
    expect(newStars[0].motion).toEqual(hip.motion);
    expect(apartAu(newStars[0], hip)).toBeCloseTo(0.3 * at.distPc, 1);
    expect(codes['promotion.place.wds-pair']).toBe(1);
    expect(codes['promotion.motion.lent']).toBe(1);
  });

  it('still resolves a constellation with no anchor to inherit from (fully-synthetic tail)', () => {
    // No AT-HYG star anywhere in the system: both anchorStar and
    // systemAnchorStar resolve null, so velocity has nothing to inherit. The
    // constellation does not need one — the boundaries classify the row's own
    // position, which inheritance could never do.
    const vel = CONSTELLATIONS.findIndex((c) => c.code.toLowerCase() === 'vel');
    const { newStars, codes } = promote(
      alsephinaCDRows(), [], inputs());
    const d = newStars.find((s) => s.gaiaSourceId === '5317053587001807104');
    expect(d, 'D promoted').toBeDefined();
    expect(d?.conIndex).toBe(vel);
    expect(d?.desigCon).toEqual(NO_DESIGNATION_CON);
    expect(d?.motion).toMatchObject({ x: 0, y: 0, z: 0 });
    expect(codes['promotion.constellation.split-from-anchor']).toBe(0);
  });

  it('mints the secondary of a pair whose primary is a held record other than the root anchor (ε Equ C)', () => {
    const epsEquA: Star = makeStar({
      gaiaSourceId: null, hip: 103569,
      absmag: 1.5,
      x: 30.0, y: 40.0, z: 10.0,
    });
    const epsEquB: Star = makeStar({
      gaiaSourceId: null, hip: 103571,
      absmag: 5.0, x: 30.01, y: 40.01, z: 10.0,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: '20591+0418-AB', comp: 'A',
        gaiaSourceId: null, hip: 103569,
        x_pc: 30.0, y_pc: 40.0, z_pc: 10.0, distPc: 54.08,
        absmag: 1.5,
        astrometryVia: 'hip2_long_baseline', orbitRole: 'primary',
      }),
      multiplesRow({
        systemId: '20591+0418-BC', comp: 'B',
        gaiaSourceId: null, hip: 103571,
        x_pc: 30.01, y_pc: 40.01, z_pc: 10.0, distPc: 55.04,
        absmag: 5.0,
        astrometryVia: 'gaia_5p', orbitRole: 'primary',
      }),
      multiplesRow({
        systemId: '20591+0418-BC', comp: 'C',
        gaiaSourceId: '1731592451377571712', hip: null,
        x_pc: 30.01, y_pc: 40.01, z_pc: 10.0, distPc: 55.04,
        absmag: 6.5, ci: 0.5, spect: 'F5',
        photometryVia: 'none', astrometryVia: 'system_inherited',
        orbitRole: 'secondary',
        sepArcsec: 10.0, paDeg: 200.0, sepPaEpochJd: 2457023.75, dmag: 1.5,
      }),
    ];
    const { newStars } = promote(rows, [epsEquA, epsEquB], inputs());
    const c = newStars.find(s => s.gaiaSourceId === '1731592451377571712');
    expect(c, 'C promoted').toBeDefined();
  });

  it('drops the unresolved-compound secondary "BC" and projects pair-row "B" off its Stage-6 anchor offset', () => {
    // 40 Eri (canonical case). The A,BC group's secondary "BC" is the
    // WDS unresolved-compound; it must NOT promote (otherwise the
    // catalog gets a ghost "Keid BC" record at ~416 AU from A, alongside
    // the resolved "Keid B" and "Keid C" — double-counting the BC
    // aggregate). And the pair-row primary "B" — appearing in BC, BD,
    // BE groups but never as a secondary of A — must NOT collocate at
    // A; it should land at its Stage-6 anchor_sep/pa offset projected
    // off the anchor (here the A,BC compound proxy geometry, since no
    // AB orbital pair animates B at runtime).
    const keid: Star = makeStar({
      gaiaSourceId: '3195919528989223040', hip: 19849,
      absmag: 5.931,
      x: 2.191467, y: 4.455210, z: -0.668480,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-A,BC', comp: 'A',
        gaiaSourceId: '3195919528989223040', hip: 19849,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 5.931,
        astrometryVia: 'gaia_5p', orbitRole: 'primary',
        sepArcsec: 83.2, paDeg: 108.0, sepPaEpochJd: 2460311.0, dmag: 5.7,
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-A,BC', comp: 'BC',
        gaiaSourceId: null, hip: null,  // compound — no own identifier
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 11.0, ci: 0.4, spect: '',
        photometryVia: 'system_inherited',
        astrometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 83.2, paDeg: 108.0, sepPaEpochJd: 2460311.0, dmag: 5.7,
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-AC', comp: 'A',
        gaiaSourceId: '3195919528989223040', hip: 19849,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 5.931,
        astrometryVia: 'gaia_5p', orbitRole: 'primary',
        sepArcsec: 77.9, paDeg: 98.0, sepPaEpochJd: 2460311.0, dmag: 6.74,
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-AC', comp: 'C',
        gaiaSourceId: '3195919254111314816', hip: null,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 5.931, ci: 0.82, spect: 'M4.5V',
        photometryVia: 'system_inherited',
        astrometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 77.9, paDeg: 98.0, sepPaEpochJd: 2460311.0, dmag: 6.74,
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-BC', comp: 'B',
        gaiaSourceId: '3195919254111315712', hip: null,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: null, ci: 0.0, spect: 'DA2.9',
        photometryVia: 'none', spectVia: 'simbad',
        astrometryVia: 'system_inherited', orbitRole: 'primary',
        sepArcsec: 7.7, paDeg: 327.0, sepPaEpochJd: 2460311.0, dmag: 1.64,
        anchorOffset: reached(83.2, 108.0),
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-BC', comp: 'C',
        gaiaSourceId: '3195919254111314816', hip: null,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 11.0, ci: 0.82, spect: 'M4.5V',
        photometryVia: 'system_inherited',
        astrometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 7.7, paDeg: 327.0, sepPaEpochJd: 2460311.0, dmag: 1.64,
      }),
    ];
    const { newStars, codes } = promote(rows, [keid], inputs());
    // The "BC" compound row drops; B and C both promote.
    expect(codes['promotion.dropped.compound-comp']).toBe(1);
    expect(familyTotal(codes, 'minted')).toBe(2);
    expect(newStars.map(s => s.gaiaSourceId ?? s.syntheticId).sort())
      .toEqual(['3195919254111314816', '3195919254111315712']);
    // B's xyz comes from projecting its 83.2″ / 108° anchor offset off
    // the anchor — NOT collocated on Keid (collocation would put B inside
    // A's disc when no AB orbital pair animates it at runtime).
    const b = newStars.find(s => s.gaiaSourceId === '3195919254111315712');
    expect(b).toBeDefined();
    if (!b) return;
    expect(b.absmag).toBe(5.931);
    expect(codes['promotion.brightness.anchor-collocated']).toBe(1);
    const dxAuFromKeid = Math.hypot(
      b.x - keid.x, b.y - keid.y, b.z - keid.z,
    ) * 206264.806;  // pc → AU at 1 pc, scaled by Keid's distance
    // 83.2″ at Keid's distance (~5 pc) projects to ~416 AU separation.
    expect(dxAuFromKeid).toBeGreaterThan(300);
    expect(dxAuFromKeid).toBeLessThan(500);
  });

  it('reuses a freshly-promoted pair-row primary as the anchor for later sub-pair groups', () => {
    // 40 Eri's BD group has B as primary again. By the time we reach
    // BD, B was promoted in BC (projected off its Stage-6 anchor offset).
    // The BD secondary D must find B via the promoted-record lookup
    // (otherwise D would also need the pair-row-primary escape, which
    // doesn't apply to D since D never appears as a primary).
    const keid: Star = makeStar({
      gaiaSourceId: '3195919528989223040', hip: 19849,
      absmag: 5.931,
      x: 2.191467, y: 4.455210, z: -0.668480,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-A,BC', comp: 'A',
        gaiaSourceId: '3195919528989223040', hip: 19849,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 5.931,
        astrometryVia: 'gaia_5p', orbitRole: 'primary',
        sepArcsec: 83.2, paDeg: 108.0, sepPaEpochJd: 2460311.0, dmag: 5.7,
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-A,BC', comp: 'BC',
        gaiaSourceId: null, hip: null,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 11.0, ci: 0.4, spect: '',
        photometryVia: 'system_inherited',
        astrometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 83.2, paDeg: 108.0, sepPaEpochJd: 2460311.0, dmag: 5.7,
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-AC', comp: 'A',
        gaiaSourceId: '3195919528989223040', hip: 19849,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 5.931,
        astrometryVia: 'gaia_5p', orbitRole: 'primary',
        sepArcsec: 77.9, paDeg: 98.0, sepPaEpochJd: 2460311.0, dmag: 6.74,
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-BC', comp: 'B',
        gaiaSourceId: '3195919254111315712', hip: null,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 11.0, ci: 0.0, spect: 'DA2.9',
        photometryVia: 'printed_hip',
        astrometryVia: 'system_inherited', orbitRole: 'primary',
        sepArcsec: 7.7, paDeg: 327.0, sepPaEpochJd: 2460311.0, dmag: 1.64,
        anchorOffset: reached(83.2, 108.0),
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-BC', comp: 'C',
        gaiaSourceId: '3195919254111314816', hip: null,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 11.0, ci: 0.82, spect: 'M4.5V',
        photometryVia: 'system_inherited',
        astrometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 7.7, paDeg: 327.0, sepPaEpochJd: 2460311.0, dmag: 1.64,
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-BD', comp: 'B',
        gaiaSourceId: '3195919254111315712', hip: null,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 11.0, ci: 0.0, spect: 'DA2.9',
        photometryVia: 'printed_hip',
        astrometryVia: 'system_inherited', orbitRole: 'primary',
        sepArcsec: 521.0, paDeg: 29.0, sepPaEpochJd: 2457389.0, dmag: 3.09,
        anchorOffset: reached(83.2, 108.0),
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '04153-0739-BD', comp: 'D',
        gaiaSourceId: '3196027418567684992', hip: null,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 11.0, ci: 1.5, spect: 'M5V',
        photometryVia: 'system_inherited',
        astrometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 521.0, paDeg: 29.0, sepPaEpochJd: 2457389.0, dmag: 3.09,
      }),
    ];
    const { newStars } = promote(rows, [keid], inputs());
    // C, B, D all promoted. Only one B record (the BD group's "B primary"
    // hits the promoted lookup and short-circuits the escape).
    const gaiaIds = newStars.map(s => s.gaiaSourceId).sort();
    expect(gaiaIds).toEqual([
      '3195919254111314816',  // C
      '3195919254111315712',  // B
      '3196027418567684992',  // D
    ].sort());
    // D is a top-level system component whose BD-pair anchor is the
    // freshly-promoted B record, so it promotes off a record that did not
    // exist when the cursor walk started.
    expect(newStars.find(s => s.gaiaSourceId === '3196027418567684992'))
      .toBeDefined();
  });

  it('escapes a blended disjoint pair-row primary onto its own synth slot (Acrux B class)', () => {
    // Acrux: A and B share HIP 60718 (both Gaia-saturated), so the BC
    // cursor's primary B resolves onto A's record. B is a disjoint
    // top-level letter — it cannot BE the anchor — and its Stage-6
    // anchor offset (from the Stage-5-rejected AB row) gives an honest
    // placement, so it mints as "Acrux B" and the BC pair anchors there.
    const acrux: Star = makeStar({
      hip: 60718, absmag: -3.77,
      x: 100, y: 0, z: 0,
      vVia: 'printed_hip',  // Gaia-saturated, so its V is the printed blend
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        anchorComp: 'A',
        systemId: '12266-6306-AC', comp: 'A', hip: 60718,
        x_pc: 100, y_pc: 0, z_pc: 0, distPc: 100,
        absmag: -3.77,
        astrometryVia: 'hip2_long_baseline', orbitRole: 'primary',
        sepArcsec: 90.1, paDeg: 202.0, dmag: 3.2,
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '12266-6306-AC', comp: 'C',
        gaiaSourceId: '6053767428923528064',
        x_pc: 100, y_pc: 0, z_pc: 0, distPc: 100,
        absmag: 1.1, ci: 0.1, spect: 'B4V',
        photometryVia: 'system_inherited',
        astrometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 90.1, paDeg: 202.0, dmag: 3.2,
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '12266-6306-BC', comp: 'B', hip: 60718,
        x_pc: 100, y_pc: 0, z_pc: 0, distPc: 100,
        absmag: -3.77, ci: -0.2, spect: 'B1V',
        photometryVia: 'printed_hip', spectVia: 'simbad',
        astrometryVia: 'system_inherited', orbitRole: 'primary',
        sepArcsec: 88.4, paDeg: 204.0, dmag: 2.1,
        anchorOffset: reached(3.5, 114.0),
        magPri: 1.55, magSec: 4.8,
      }),
      multiplesRow({
        anchorComp: 'A',
        systemId: '12266-6306-BC', comp: 'C',
        gaiaSourceId: '6053767428923528064',
        x_pc: 100, y_pc: 0, z_pc: 0, distPc: 100,
        absmag: 1.1, ci: 0.1, spect: 'B4V',
        photometryVia: 'system_inherited',
        astrometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 88.4, paDeg: 204.0, dmag: 2.1,
      }),
    ];
    const { newStars, codes } = promote(rows, [acrux], inputs());
    const b = newStars.find(s => s.syntheticId === 'synth-12266-6306-B');
    expect(b).toBeDefined();
    if (!b) return;
    expect(b.hip).toBeNull();  // inherited blend HIP stripped
    // Placed 3.5″ off A at A's 100 pc — ~350 AU, never collocated.
    const sepAu = Math.hypot(b.x - acrux.x, b.y - acrux.y, b.z - acrux.z)
      * 206264.806;
    expect(sepAu).toBeGreaterThan(300);
    expect(sepAu).toBeLessThan(400);
    expect(codes['promotion.dropped.collocated-primary']).toBe(0);
    // B's row claims its own photometry, but that magnitude was
    // reached through A's shared HIP — it is the pair's BLEND (−3.77).
    // The escape takes B's own WDS V=1.55 at the 100 pc system distance
    // instead: M = 1.55 − 5·log₁₀(10) = −3.45. And A dims by B's flux so
    // total system light is conserved.
    expect(b.absmag).toBeCloseTo(-3.45, 6);
    expect(codes['promotion.brightness.wds-mag']).toBe(1);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    const flux = (m: number) => Math.pow(10, -0.4 * m);
    expect(
      -2.5 * Math.log10(flux(acrux.absmag) + flux(b.absmag)),
    ).toBeCloseTo(-3.77, 2);
    // C minted once (AC cursor); the BC duplicate dedups.
    expect(newStars.filter(s => s.gaiaSourceId === '6053767428923528064'))
      .toHaveLength(1);
  });

  // 00101+3825 shape: Stage 6 chains every offset from A, which carries no
  // identifier, so promotion anchors on D instead.
  function idlessAnchorRoot(dOffset: { sep: number; pa: number } | null): MultiplesTsvRow[] {
    const root = { anchorComp: 'A', x_pc: 100, y_pc: 0, z_pc: 0, distPc: 100,
      astrometryVia: 'system_inherited' as const, absmag: 8.0, magPri: 9.0, magSec: 10.0 };
    return [
      multiplesRow({ ...root, systemId: '00101+3825-AE', comp: 'A', orbitRole: 'primary',
        sepArcsec: 30.0, paDeg: 10.0 }),
      multiplesRow({ ...root, systemId: '00101+3825-AE', comp: 'E', orbitRole: 'secondary',
        sepArcsec: 30.0, paDeg: 10.0, anchorOffset: reached(30.0, 10.0) }),
      multiplesRow({ ...root, systemId: '00101+3825-DF', comp: 'D', hip: 823,
        orbitRole: 'primary', sepArcsec: 5.0, paDeg: 0.0,
        anchorOffset: dOffset ? reached(dOffset.sep, dOffset.pa) : { kind: 'unreached' } }),
      multiplesRow({ ...root, systemId: '00101+3825-DF', comp: 'F', orbitRole: 'secondary',
        sepArcsec: 5.0, paDeg: 0.0 }),
      multiplesRow({ ...root, systemId: '00101+3825-HI', comp: 'H', orbitRole: 'primary',
        sepArcsec: 4.0, paDeg: 90.0, anchorOffset: reached(42.1, 269.0) }),
      multiplesRow({ ...root, systemId: '00101+3825-HI', comp: 'I', orbitRole: 'secondary',
        sepArcsec: 4.0, paDeg: 90.0 }),
    ];
  }

  it('re-bases a pair-row primary onto the resolvable anchor Stage 6 did not chain from', () => {
    const d: Star = makeStar({ hip: 823, absmag: 8.0, x: 100, y: 0, z: 0 });
    const { newStars } = promote(
      idlessAnchorRoot({ sep: 55.5, pa: 259.0 }), [d], inputs(),
    );
    const h = newStars.find(s => s.syntheticId === 'synth-00101+3825-H');
    expect(h).toBeDefined();
    if (!h) return;
    const own = polarToTangent(42.1, 269);
    const anchor = polarToTangent(55.5, 259);
    const { sepArcsec, paDeg } = tangentToPolar({
      eastArcsec: own.eastArcsec - anchor.eastArcsec,
      northArcsec: own.northArcsec - anchor.northArcsec,
    });
    const expected = projectFromSepPa(d.x, d.y, d.z, sepArcsec, paDeg);
    expect(h.x).toBeCloseTo(expected?.x ?? NaN, 12);
    expect(h.y).toBeCloseTo(expected?.y ?? NaN, 12);
    expect(h.z).toBeCloseTo(expected?.z ?? NaN, 12);
    expect(newStars.map(s => s.syntheticId)).not.toContain('synth-00101+3825-A');
  });

  it('judges a re-based escape member\'s blend separation on the re-based offset', () => {
    const d: Star = makeStar({
      hip: 823, absmag: 3.0, x: 100, y: 0, z: 0, vVia: 'printed_hip',
    });
    const rows = idlessAnchorRoot({ sep: 6.0, pa: 180.0 }).map((r) =>
      r.comp === 'H' ? { ...r, anchorOffset: reached(5.0, 0.0) } : r);
    const { stats } = promote(rows, [d], inputs());
    expect(stats.companionBlendDimBeyondSeparation).toBe(1);
  });

  it('refuses the offset when promotion\'s anchor is unreached from Stage 6\'s letter', () => {
    const d: Star = makeStar({ hip: 823, absmag: 8.0, x: 100, y: 0, z: 0 });
    const { newStars, codes } = promote(
      idlessAnchorRoot(null), [d], inputs(),
    );
    expect(newStars.map(s => s.syntheticId)).not.toContain('synth-00101+3825-H');
    expect(newStars.map(s => s.syntheticId)).not.toContain('synth-00101+3825-A');
    expect(codes['promotion.dropped.collocated-primary']).toBe(2);
  });

  describe('a companion copying a third star\'s identifiers', () => {
    const COPY_OF_A = inheritedFrom('A', 'blend');
    const A = '1408829808273172736';
    const orbit = { pDays: 1000, tJd: 2451545, e: 0, aAU: 5, omegaRad: 0, q: 0.5 };
    const starA = () => makeStar({ gaiaSourceId: A, absmag: 3, x: 50, y: 0, z: 0, vVia: 'gaia_riello', distVia: 'gaia_dr3_inversion' });
    const end = (over: Parameters<typeof multiplesRow>[0]) => multiplesRow({
      anchorComp: 'A', gaiaSourceId: A, x_pc: 50, distPc: 50, astrometryVia: 'system_inherited', photometryVia: 'system_inherited', ...over,
    });

    it('mints it and leaves the third star alone, where Gaia rejects that star\'s fit (16492+4559 BC)', () => {
      const a = starA();
      const before = { ...a };
      const { newStars, codes } = promote([
        end({ systemId: '16492+4559-AB', comp: 'A', orbitRole: 'primary', sepArcsec: 2, paDeg: 90, dmag: 1 }),
        end({ systemId: '16492+4559-AB', comp: 'B', gaiaOrigin: COPY_OF_A, sepArcsec: 2, paDeg: 90, dmag: 1 }),
        end({ systemId: '16492+4559-BC', comp: 'B', gaiaOrigin: COPY_OF_A, orbitRole: 'primary', sepArcsec: 0.1, paDeg: 0, dmag: 0.5, ...orbit }),
        end({ systemId: '16492+4559-BC', comp: 'C', gaiaOrigin: COPY_OF_A, sepArcsec: 0.1, paDeg: 0, dmag: 0.5, ...orbit }),
      ], [a], inputs({ gaiaAstrometry: new Map([[A, calibratedGaiaRow({ parallaxMas: 20, parallaxErrorMas: 0.5, ruwe: 5, ipdFracMultiPeak: 40, gMag: 6 })]]) }));
      expect(newStars.map((s) => s.syntheticId)).toEqual(['synth-16492+4559-B', 'synth-16492+4559-C']);
      expect(familyTotal(codes, 'existing.recurated')).toBe(0);
      expect([a.x, a.y, a.z, a.ci, a.distVia]).toEqual([before.x, before.y, before.z, before.ci, before.distVia]);
    });

    it('takes its light out of the star it copies, though another row minted it first (18065+4022 C)', () => {
      const B = '2112565327661099008';
      const a = starA();
      const b = makeStar({ gaiaSourceId: B, absmag: 4, x: 50, y: 0.0005, z: 0, vVia: 'gaia_riello' });
      const cCopiesB = { gaiaSourceId: B, gaiaOrigin: inheritedFrom('B', 'blend') };
      const { newStars, codes } = promote([
        end({ systemId: 'W-AC', comp: 'A', orbitRole: 'primary', sepArcsec: 2.8, paDeg: 80, dmag: 1 }),
        end({ systemId: 'W-AC', comp: 'C', ...cCopiesB, sepArcsec: 2.8, paDeg: 80, dmag: 1 }),
        end({ systemId: 'W-BC', comp: 'B', gaiaSourceId: B, orbitRole: 'primary', photometryVia: 'gaia_riello', absmag: 4, sepArcsec: 0.3, paDeg: 221, dmag: 0, magPri: 7.5, magSec: 7.5 }),
        end({ systemId: 'W-BC', comp: 'C', ...cCopiesB, sepArcsec: 0.3, paDeg: 221, dmag: 0, magPri: 8.25, magSec: 8.25 }),
      ], [a, b], inputs());
      expect(newStars).toHaveLength(1);
      expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
      expect([a.absmag, b.absmag, newStars[0].absmag]).toEqual([3, expect.closeTo(4 + 2.5 * Math.log10(2), 6), expect.closeTo(4 + 2.5 * Math.log10(2), 6)]);
    });

    it('is still registered with the star it copies when a sibling mint anchored it first', () => {
      const a = starA();
      const { codes, newStars } = promote([
        end({ systemId: 'W-AB', comp: 'A', orbitRole: 'primary', photometryVia: 'gaia_riello', absmag: 3, sepArcsec: 0.4, paDeg: 90, dmag: 0.5 }),
        end({ systemId: 'W-AB', comp: 'B', gaiaOrigin: COPY_OF_A, sepArcsec: 0.4, paDeg: 90, dmag: 0.5 }),
        end({ systemId: 'W-BC', comp: 'B', gaiaOrigin: COPY_OF_A, orbitRole: 'primary', sepArcsec: 0.1, paDeg: 0, dmag: 0, magPri: 7.7, magSec: 7.7 }),
        end({ systemId: 'W-BC', comp: 'C', gaiaOrigin: COPY_OF_A, sepArcsec: 0.1, paDeg: 0, dmag: 0, magPri: 7.7, magSec: 7.7 }),
        end({ systemId: 'W-AC', comp: 'A', orbitRole: 'primary', photometryVia: 'gaia_riello', absmag: 3, sepArcsec: 0.4, paDeg: 80, dmag: 0.5, magPri: 7.2, magSec: 7.7 }),
        end({ systemId: 'W-AC', comp: 'C', gaiaOrigin: COPY_OF_A, sepArcsec: 0.4, paDeg: 80, dmag: 0.5, magPri: 7.2, magSec: 7.7 }),
      ], [a], inputs());
      const c = newStars.find((s) => s.syntheticId === 'synth-W-C')!;
      expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
      const flux = (m: number) => 10 ** (-0.4 * m);
      expect(flux(a.absmag) + flux(c.absmag)).toBeLessThanOrEqual(flux(3) * 1.001);
    });

    it('shares one velocity across a drawn orbit whose companion another row minted', () => {
      const a = makeStar({ gaiaSourceId: A, absmag: 3, x: 50, y: 0, z: 0, motion: moving(1e-5, 0, 0) });
      const b = makeStar({ gaiaSourceId: '8', absmag: 4, x: 50, y: 0.0005, z: 0, motion: moving(3e-5, 0, 0) });
      const { newStars, rows } = promote([
        end({ systemId: 'W-AC', comp: 'A', orbitRole: 'primary', sepArcsec: 2, paDeg: 80, dmag: 1 }),
        end({ systemId: 'W-AC', comp: 'C', gaiaSourceId: null, sepArcsec: 2, paDeg: 80, dmag: 1 }),
        end({ systemId: 'W-BC', comp: 'B', gaiaSourceId: '8', orbitRole: 'primary', sepArcsec: 0.1, paDeg: 0, dmag: 0.5, ...orbit }),
        end({ systemId: 'W-BC', comp: 'C', gaiaSourceId: null, sepArcsec: 0.1, paDeg: 0, dmag: 0.5, ...orbit }),
      ], [a, b], inputs());
      expect(rows[3].outcome).toMatchObject({ kind: 'adopted', via: 'earlier-mint' });
      expect([b.motion.x, newStars[0].motion.x]).toEqual([expect.closeTo(2e-5, 12), expect.closeTo(2e-5, 12)]);
    });

    it('anchors a pair on its primary\'s own mint where another star\'s record holds its HIP (15268+2840 BC)', () => {
      const a = makeStar({ gaiaSourceId: A, hip: 75602, absmag: 3, x: 50, y: 0, z: 0 });
      const b = { gaiaSourceId: '9', hip: 75602 };
      const { rows } = promote([
        end({ systemId: 'W-AB', comp: 'A', orbitRole: 'primary', sepArcsec: 0.3, paDeg: 83, dmag: 0.5 }),
        end({ systemId: 'W-AB', comp: 'B', ...b, sepArcsec: 0.3, paDeg: 83, dmag: 0.5 }),
        end({ systemId: 'W-BC', comp: 'B', ...b, orbitRole: 'primary', sepArcsec: 0.4, paDeg: 45, dmag: 1.8, anchorOffset: reached(0.3, 83) }),
        end({ systemId: 'W-BC', comp: 'C', gaiaSourceId: null, sepArcsec: 0.4, paDeg: 45, dmag: 1.8 }),
      ], [a], inputs());
      expect([rows[1].outcome.kind, rows[2].outcome]).toEqual(['minted', { kind: 'pair-anchor', ownStar: true }]);
      expect([rows[2].anchor, rows[3].anchor]).toEqual(['multiples:W-AB/B', 'multiples:W-AB/B']);
    });
  });

  it('keeps the blended anchor hit when the disjoint primary has no honest placement', () => {
    // Same shape, but no Stage-6 anchor offset reaches B: the escape
    // attempt drops (promotion.dropped.collocated-primary) and the cursor falls back
    // to the anchor record, exactly the pre-escape behaviour.
    const anchor: Star = makeStar({
      hip: 60718, absmag: -3.77, x: 100, y: 0, z: 0,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: '12266-6306-AC', comp: 'A', hip: 60718,
        x_pc: 100, y_pc: 0, z_pc: 0, distPc: 100,
        absmag: -3.77,
        astrometryVia: 'hip2_long_baseline', orbitRole: 'primary',
        sepArcsec: 90.1, paDeg: 202.0, dmag: 3.2,
      }),
      multiplesRow({
        systemId: '12266-6306-BC', comp: 'B', hip: 60718,
        x_pc: 100, y_pc: 0, z_pc: 0, distPc: 100,
        absmag: -3.77, photometryVia: 'printed_hip',
        astrometryVia: 'system_inherited', orbitRole: 'primary',
        sepArcsec: 88.4, paDeg: 204.0, dmag: 2.1,
      }),
      multiplesRow({
        systemId: '12266-6306-BC', comp: 'C',
        gaiaSourceId: '6053767428923528064',
        x_pc: 100, y_pc: 0, z_pc: 0, distPc: 100,
        absmag: 1.1, ci: 0.1, spect: 'B4V',
        photometryVia: 'system_inherited',
        astrometryVia: 'system_inherited', orbitRole: 'secondary',
        sepArcsec: 88.4, paDeg: 204.0, dmag: 2.1, magPri: 2.7, magSec: 4.8,
      }),
    ];
    const { newStars, codes } = promote(rows, [anchor], inputs());
    expect(codes['promotion.dropped.collocated-primary']).toBe(1);
    // B drops for want of an honest placement; C still promotes, anchored
    // on the blend record as before.
    expect(newStars.map(s => s.gaiaSourceId ?? s.syntheticId))
      .toEqual(['6053767428923528064']);
  });

  it('skips pair-row-primary promotion when the row has no own gaia AND no own hip', () => {
    // Defensive: a pair-row primary without an identifier can't be
    // addressed post-promotion. Falls through with no escape; the
    // cursor's secondaries proceed without an anchor, and most drop
    // for lack of a primary's catalog row.
    const keid: Star = makeStar({
      gaiaSourceId: '3195919528989223040', hip: 19849,
      absmag: 5.931,
      x: 2.191467, y: 4.455210, z: -0.668480,
    });
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: '04153-0739-AC', comp: 'A',
        gaiaSourceId: '3195919528989223040', hip: 19849,
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 5.931,
        astrometryVia: 'gaia_5p', orbitRole: 'primary',
        sepArcsec: 77.9, paDeg: 98.0, sepPaEpochJd: 2460311.0, dmag: 6.74,
      }),
      multiplesRow({
        systemId: '04153-0739-XY', comp: 'X',
        gaiaSourceId: null, hip: null,  // no own ID
        x_pc: 2.191467, y_pc: 4.455210, z_pc: -0.668480, distPc: 5.0,
        absmag: 11.0, ci: 0.0, spect: '',
        photometryVia: 'printed_hip',
        astrometryVia: 'system_inherited', orbitRole: 'primary',
        sepArcsec: 7.7, paDeg: 327.0, sepPaEpochJd: 2460311.0, dmag: 1.0,
      }),
    ];
    const { newStars } = promote(rows, [keid], inputs());
    // No promotion for the no-ID X primary.
    expect(newStars.find(s => s.syntheticId === 'synth-04153-0739-X')).toBeUndefined();
  });

  it('skips standalone-role rows (orbit_role !== "secondary")', () => {
    const rows: MultiplesTsvRow[] = [
      multiplesRow({
        systemId: '07346+3153-_A', comp: 'A',
        gaiaSourceId: '999', orbitRole: 'standalone',
        absmag: 5.0,
      }),
    ];
    const { codes } = promote(rows, [], inputs());
    expect(familyTotal(codes, 'minted')).toBe(0);
    expect(rows).toHaveLength(1);
  });
});

describe('promoteCompanions / a parked record does not arrive by promotion', () => {
  // σ Ori's shape at the promotion seam, from the build in which HIP 26549 was
  // still parked: Gaia fitted no parallax, HIP2's 3.04 ± 8.92 mas fell under the
  // S/N floor, and the pair row states the very distance that refused value
  // inverts to, carried as `hip2_long_baseline`. Promoting would re-serve it.
  // The bound-sibling tier now places the record off HIP 26551 D's clean fit, so
  // this is the shape the gate refuses rather than a row it refuses today.
  const PARKED_HIP = 26549;
  const PARKED_SOURCE = '3216486443742786048';
  const anchor = makeStar({
    hip: 26551, gaiaSourceId: '3216486478101982592',
    x: 37.361449, y: 401.989966, z: -18.330760,
  });
  const rows: MultiplesTsvRow[] = [
    multiplesRow({
      systemId: '05387-0236-AB,D', comp: 'D', hip: 26551,
      gaiaSourceId: '3216486478101982592', orbitRole: 'primary',
      distPc: 404.138377, x_pc: 37.361449, y_pc: 401.989966, z_pc: -18.330760,
    }),
    multiplesRow({
      systemId: '05387-0236-AB,D', comp: 'AB', hip: PARKED_HIP,
      gaiaSourceId: PARKED_SOURCE, orbitRole: 'secondary',
      astrometryVia: 'hip2_long_baseline', distPc: 328.947368,
      x_pc: 30.429843, y_pc: 327.196781, z_pc: -14.921882,
      sepArcsec: 13.5, paDeg: 84.0, dmag: -2.8, magPri: 6.56, magSec: 3.76,
    }),
  ];

  it('mints the row where nothing is parked — the control', () => {
    const { newStars, codes } = promote(
      rows, [anchor], inputs(),
    );
    expect(newStars).toHaveLength(1);
    expect(familyTotal(codes, 'dropped.parked-record')).toBe(0);
  });

  it('refuses it once the ledger names the record, counts the refusal and names the parked record', () => {
    const { newStars, rows: promoted, codes } = promote(
      rows, [anchor], inputs({ refusals: refusalIndex([{
        gaiaSourceId: PARKED_SOURCE, hip: PARKED_HIP,
        refusedPlxMas: [3.04], originKey: 'i259:1',
      }]) }),
    );
    expect(newStars).toHaveLength(0);
    expect(familyTotal(codes, 'dropped.parked-record')).toBe(1);
    expect(familyTotal(codes, 'minted')).toBe(0);
    expect(promoted.map((r) => r.outcome)).toContainEqual(expect.objectContaining({
      kind: 'dropped', reason: 'parked-record', parked: 'i259:1',
    }));
  });

  it('names a parked record by its HIP alone — the no-Gaia half of the cohort', () => {
    const { codes } = promote(
      rows, [anchor], inputs({ refusals: refusalIndex([{
        gaiaSourceId: null, hip: PARKED_HIP,
        refusedPlxMas: [3.04], originKey: 'i259:1',
      }]) }),
    );
    expect(familyTotal(codes, 'dropped.parked-record')).toBe(1);
  });

  // The population this refusal mostly catches, and the reason it sits where it
  // does. WDS 01425+5000 is the real shape: Stage 2/3 bind ONE blended source
  // to both components, so comp A (primary, parked) and comp B (secondary) each
  // read hip 7979 / source 405578335904111744, and B's row states the primary's
  // refused 1030.93 pc. Left to run, the HIP and Gaia inheritance gates below
  // strip B's borrowed ids and mint it a synth record at exactly that distance
  // — which is why the refusal has to come first. The SID ledger records this
  // one as a presence event on 01425+5000 B.
  const BLEND_HIP = 7979;
  const BLEND_SOURCE = '405578335904111744';
  const blendedPrimary = makeStar({
    hip: BLEND_HIP, gaiaSourceId: BLEND_SOURCE,
    x: 300, y: 900, z: -40,
  });
  const blendedRows: MultiplesTsvRow[] = [
    multiplesRow({
      systemId: '01425+5000-AB', comp: 'A', hip: BLEND_HIP,
      gaiaSourceId: BLEND_SOURCE, orbitRole: 'primary',
      astrometryVia: 'hip2_long_baseline', distPc: 1030.927835,
      x_pc: 300, y_pc: 900, z_pc: -40,
    }),
    multiplesRow({
      systemId: '01425+5000-AB', comp: 'B', hip: BLEND_HIP,
      gaiaSourceId: BLEND_SOURCE, orbitRole: 'secondary',
      astrometryVia: 'hip2_long_baseline', distPc: 1030.927835,
      x_pc: 300, y_pc: 900, z_pc: -40,
      sepArcsec: 0.3, paDeg: 112.0, dmag: 1.0, magPri: 6.5, magSec: 7.5,
    }),
  ];

  it('mints the sibling from the blended id where nothing is parked, stripping '
    + 'the borrowed ids to a synth key — the control', () => {
    const { newStars, codes } = promote(
      blendedRows, [blendedPrimary], inputs(),
    );
    expect(newStars).toHaveLength(1);
    expect(newStars[0].hip).toBeNull();
    expect(newStars[0].syntheticId).toBe('synth-01425+5000-B');
    expect(familyTotal(codes, 'dropped.parked-record')).toBe(0);
  });

  it('refuses that sibling once the ledger names the id it borrowed, before '
    + 'the inheritance gates can turn it into a synth record', () => {
    const { newStars, codes } = promote(
      blendedRows, [blendedPrimary], inputs({ refusals: refusalIndex([{
        gaiaSourceId: BLEND_SOURCE, hip: BLEND_HIP,
        refusedPlxMas: [0.97], originKey: 'i259:1',
      }]) }),
    );
    expect(newStars).toHaveLength(0);
    expect(familyTotal(codes, 'dropped.parked-record')).toBe(1);
    // The borrowed HIP is the primary's, so the row carries no per-component
    // fit and refusing it withholds no measurement of B's own. That zero is
    // the refusal's warrant, not a note — ../distance/parallax/README.md#companion-promotion-may-not-walk-a-refused-measurement-back-in.
    expect(codes['promotion.fit.owned']).toBe(0);
    expect(codes['promotion.dropped.parked-record.gaia-5p']).toBe(0);
  });

  // The pin asks about the ROUTE, not the placement built on it: refusing
  // withholds the component's own MEASUREMENT, which a row states whether or
  // not Stage 3 baked it an xyz. Both shapes have to reach the count, and the
  // second is the one a placement test would miss.
  const withPlacement: Partial<Pick<MultiplesTsvRow, 'x_pc' | 'y_pc' | 'z_pc'>>[] = [
    {}, { x_pc: null, y_pc: null, z_pc: null },
  ];
  for (const placement of withPlacement) {
    const label = placement.x_pc === null ? 'no xyz of its own' : 'a placement too';
    it(`counts a refused row that DID carry a per-component fit as promotion.fit.owned, with ${label}`, () => {
      const ownFit = blendedRows.map((r) => (r.comp === 'B'
        ? {
          ...r, hip: 7980, hipOrigin: OWN, astrometryVia: 'gaia_5p' as const,
          gaiaSourceId: '405578335904111745', gaiaOrigin: OWN, resolveVia: 'simbad_xid' as const, ...placement,
        }
        : r));
      const { codes } = promote(
        ownFit, [blendedPrimary], inputs({ refusals: refusalIndex([{
          gaiaSourceId: '405578335904111745', hip: 7980,
          refusedPlxMas: [0.97], originKey: 'i259:1',
        }]) }),
      );
      expect(familyTotal(codes, 'dropped.parked-record')).toBe(1);
      expect(codes['promotion.dropped.parked-record.gaia-5p']).toBe(1);
      expect(codes['promotion.fit.owned']).toBe(1);
    });
  }

  // The cascade pushes one value per tier it refuses, so a record reaches the
  // gate with a LIST and the row has to match any of it. 01425+5000's own
  // refusals are 0.97 and 5.1696 mas; HIP 90996's are 5.45 and 6.8354.
  const SECOND_REFUSAL_MAS = 5.1696;
  const statesSecondRefusal = blendedRows.map(
    (r) => ({ ...r, distPc: 1000 / SECOND_REFUSAL_MAS }),
  );

  it('matches the row against every parallax refused on the record, not only '
    + 'the first', () => {
    const { codes } = promote(
      statesSecondRefusal, [blendedPrimary], inputs({ refusals: refusalIndex([{
        gaiaSourceId: BLEND_SOURCE, hip: BLEND_HIP,
        refusedPlxMas: [0.97, SECOND_REFUSAL_MAS], originKey: 'i259:1',
      }]) }),
    );
    expect(familyTotal(codes, 'dropped.parked-record')).toBe(1);
  });

  it('promotes where the row states none of them — a second refusal does not '
    + 'widen the refusal back out to the id', () => {
    const { newStars, codes } = promote(
      blendedRows, [blendedPrimary], inputs({ refusals: refusalIndex([{
        gaiaSourceId: BLEND_SOURCE, hip: BLEND_HIP,
        refusedPlxMas: [SECOND_REFUSAL_MAS, 6.8354], originKey: 'i259:1',
      }]) }),
    );
    expect(familyTotal(codes, 'dropped.parked-record')).toBe(0);
    expect(newStars).toHaveLength(1);
  });

  it('reaches a refusal indexed under the row\'s HIP where its Gaia source '
    + 'carries a different one — the two indexes are read as one list', () => {
    const { codes } = promote(
      statesSecondRefusal, [blendedPrimary], inputs({ refusals: refusalIndex([
        {
          gaiaSourceId: BLEND_SOURCE, hip: null,
          refusedPlxMas: [0.97], originKey: 'i259:1',
        },
        {
          gaiaSourceId: null, hip: BLEND_HIP,
          refusedPlxMas: [SECOND_REFUSAL_MAS], originKey: 'i259:1',
        },
      ]) }),
    );
    expect(familyTotal(codes, 'dropped.parked-record')).toBe(1);
  });

  // α Her, the case the measurement match exists for. The primaries admit
  // HD 156015 — the blend Gaia fitted one 2p source to — and SIMBAD publishes a
  // Gaia-release parallax for it, 9.9114 ± 0.4882 mas, which the 2p skip rule
  // refuses, so the blend parks as a refusal. All three of Rasalgethi's
  // component rows carry that source_id while stating 110.253583 pc, which is
  // Rasalgethi's own HIP2 distance and 8.5% off the refused 100.894 pc. Keying
  // on the id alone cost the system its B, Ba and Bb beside a primary that
  // ships.
  const ALF_HER_BLEND_SOURCE = '4541877995116193408';
  const ALF_HER_REFUSED_MAS = 9.9114;
  const rasalgethi = makeStar({
    hip: 84345, gaiaSourceId: null,
    x: -20.995612, y: -104.710117, z: 27.401246,
  });
  const alfHerRows: MultiplesTsvRow[] = [
    multiplesRow({
      systemId: '17146+1423-AB', comp: 'A', hip: 84345, orbitRole: 'primary',
      astrometryVia: 'hip2_long_baseline', distPc: 110.253583,
      x_pc: -20.995612, y_pc: -104.710117, z_pc: 27.401246,
    }),
    multiplesRow({
      systemId: '17146+1423-AB', comp: 'B', hip: 84345,
      gaiaSourceId: ALF_HER_BLEND_SOURCE, orbitRole: 'secondary',
      astrometryVia: 'hip2_long_baseline', distPc: 110.253583,
      x_pc: -20.995612, y_pc: -104.710117, z_pc: 27.401246,
      sepArcsec: 4.9, paDeg: 101.0, dmag: 1.92, magPri: 3.48, magSec: 5.4,
    }),
  ];

  it('promotes a component carrying the parked blend\'s source_id where the '
    + 'distance it states is the anchor\'s own, not the refused value', () => {
    const { newStars, codes } = promote(
      alfHerRows, [rasalgethi], inputs({ refusals: refusalIndex([{
        gaiaSourceId: ALF_HER_BLEND_SOURCE, hip: null,
        refusedPlxMas: [ALF_HER_REFUSED_MAS], originKey: 'i259:1',
      }]) }),
    );
    expect(familyTotal(codes, 'dropped.parked-record')).toBe(0);
    expect(newStars).toHaveLength(1);
  });

  it('refuses the same row once the refused parallax IS what it states, at '
    + 'either precision a dist_pc cell is printed to', () => {
    for (const distPc of [110.253583, 110.2536]) {
      const { codes } = promote(
        alfHerRows.map((r) => ({ ...r, distPc })), [rasalgethi],
        inputs({ refusals: refusalIndex([{
          gaiaSourceId: ALF_HER_BLEND_SOURCE, hip: null,
          refusedPlxMas: [1000 / 110.253583], originKey: 'i259:1',
        }]) }),
      );
      expect(familyTotal(codes, 'dropped.parked-record'), String(distPc)).toBe(1);
    }
  });
});

describe('an existing member whose own 5p solution Gaia rejects', () => {
  const SIRIUS_B_SOURCE = '2947050466531873024';
  const recuratedTotal = (codes: PromotionCounts): number => familyTotal(codes, 'existing.recurated');

  function siriusRows() {
    return [
      multiplesRow({
        systemId: '06451-1643-AB', comp: 'A', hip: 32349,
        x_pc: -0.494207, y_pc: 2.476725, z_pc: -0.758737, distPc: 2.637061,
        absmag: 1.454, spect: 'A0mA1Va', spectVia: 'simbad',
        photometryVia: 'printed_hip', orbitRole: 'primary',
        sepArcsec: 11.1, paDeg: 59.0, dmag: 9.91, magPri: -1.47, magSec: 8.44,
      }),
      multiplesRow({
        systemId: '06451-1643-AB', comp: 'B', gaiaSourceId: SIRIUS_B_SOURCE,
        x_pc: -0.494207, y_pc: 2.476725, z_pc: -0.758737, distPc: 2.637061,
        absmag: null, spect: 'DA1.9', spectVia: 'simbad',
        astrometryVia: 'system_inherited', photometryVia: 'none',
        orbitRole: 'secondary',
        sepArcsec: 11.1, paDeg: 59.0, dmag: 9.91, magPri: -1.47, magSec: 8.44,
      }),
    ];
  }

  const siriusA = () => makeStar({
    hip: 32349, absmag: 1.454, spectDisplay: 'A0mA1Va',
    x: -0.494207, y: 2.476725, z: -0.758737,
    motion: moving(8.9e-6, -6.1e-6, -1.4e-5),
  });

  // B's own Gaia position, ~7.3" off A rather than the measured 11.1".
  const siriusB = () => makeStar({
    gaiaSourceId: SIRIUS_B_SOURCE, distVia: 'bailer_jones',
    absmag: 11.4666, spectDisplay: 'DA1.9',
    x: -0.494296, y: 2.476716, z: -0.75871,
    motion: moving(1.2e-5, -2.0e-6, -9.0e-6),
  });

  function rejectedFit() {
    return new Map([[SIRIUS_B_SOURCE, calibratedGaiaRow({
      parallaxMas: 374.4896, parallaxErrorMas: 0.2313,
      ruwe: 2.4191, ipdFracMultiPeak: 18, gMag: 8.524133,
    })]]);
  }

  function acceptedFit() {
    return new Map([[SIRIUS_B_SOURCE, calibratedGaiaRow({
      parallaxMas: 374.4896, parallaxErrorMas: 0.2313,
      ruwe: 1.02, ipdFracMultiPeak: 0, gMag: 8.524133,
    })]]);
  }

  it('takes the pair geometry, the systemic velocity and the curated brightness', () => {
    const a = siriusA();
    a.distVia = 'hip2_parallax';
    const b = siriusB();
    const { newStars, rewrites, codes } = promote(
      siriusRows(), [a, b], inputs({ gaiaAstrometry: rejectedFit() }),
    );
    expect(newStars).toHaveLength(0);
    expect(codes['promotion.existing.recurated.dmag-imputed']).toBe(1);
    const rewrite = rewrites.get(b)!;
    expect(rewrite.sizing.pass).toBe('recurated');
    expect(rewrite.sizing.radius.rSun).toBe(b.physicalRadius);
    expect(rewrite.brightness).toEqual([{
      pass: 'recurated', source: 'dmag_imputed', absmag: b.absmag, av: 0, ci: 'own',
    }]);
    expect(rewrites.has(a)).toBe(false);
    // Placed at the anchor's distance, so it claims the anchor's tier — the
    // optical-double suppression reads distVia as the placement's provenance.
    expect(b.distVia).toBe('hip2_parallax');
    // 11.1" at 2.637061 pc is 29.27 AU, against the 19.1 its own fit gave.
    const sepAu = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * AU_PER_PC;
    expect(sepAu).toBeCloseTo(29.27, 1);
    // A's velocity, so the systemic blend cannot drag A's proper motion.
    expect(b.motion).toEqual(a.motion);
    // A's 1.454 plus the WDS 9.91 magnitude difference.
    expect(b.absmag).toBeCloseTo(11.364, 3);
    // Not read off the astrometric fit, so untouched.
    expect(b.spectDisplay).toBe('DA1.9');
  });

  it('references a WDS magnitude to the distance the member now sits at', () => {
    const a = siriusA();
    const b = siriusB();
    const rows = siriusRows();
    // No Δmag, and a dist_pc from the rejected fit rather than the anchor's.
    Object.assign(rows[1], { dmag: null, distPc: 2.9 });
    const { codes } = promote(
      rows, [a, b], inputs({ gaiaAstrometry: rejectedFit() }),
    );
    expect(codes['promotion.existing.recurated.wds-mag']).toBe(1);
    const dNew = Math.hypot(b.x, b.y, b.z);
    expect(b.absmag).toBeCloseTo(8.44 - 5 * Math.log10(dNew / 10), 6);
  });

  it('holds its own apparent brightness when no curated source answers', () => {
    const a = siriusA();
    const b = siriusB();
    const rows = siriusRows();
    Object.assign(rows[1], {
      dmag: null, magSec: null, spectVia: 'simbad_source_shared',
      absmag: 11.4666, photometryVia: 'gaia_riello',
    });
    Object.assign(b, { x: b.x * 1.1, y: b.y * 1.1, z: b.z * 1.1 });
    const dOld = Math.hypot(b.x, b.y, b.z);
    const apparentBefore = b.absmag + 5 * Math.log10(dOld / 10);
    const { rewrites, codes } = promote(
      rows, [a, b], inputs({ gaiaAstrometry: rejectedFit() }),
    );
    expect(codes['promotion.existing.recurated.held']).toBe(1);
    const dNew = Math.hypot(b.x, b.y, b.z);
    expect(rewrites.get(b)!.brightness).toEqual([{
      pass: 'recurated', source: 'held', absmag: b.absmag, fromPc: dOld, toPc: dNew, avFrom: 0, avTo: 0,
    }]);
    expect(recuratedRecords(rewrites)).toEqual([b]);
    expect(dNew).not.toBeCloseTo(dOld, 6);
    expect(b.absmag + 5 * Math.log10(dNew / 10)).toBeCloseTo(apparentBefore, 9);
  });

  it('dims the anchor by the Δmag re-split, not by the curated light it lent', () => {
    // A printed blend of A+B at 5″, Δmag 0.5: the curated B is A+Δmag, so
    // subtracting it as an independent 'own' measurement would take A's own
    // light out of A.
    const a = siriusA();
    Object.assign(a, { absmag: 1.0, vVia: 'printed_hip' });
    const b = siriusB();
    const rows = siriusRows();
    const blend = 1.0 + 5 * Math.log10(2.637061 / 10);
    const split = 2.5 * Math.log10(1 + 10 ** -0.2);
    for (const r of rows) {
      Object.assign(r, {
        sepArcsec: 5, dmag: 0.5, magPri: blend + split, magSec: blend + split + 0.5,
      });
    }
    Object.assign(rows[0], { absmag: 1.0 });
    const { rewrites, codes } = promote(
      rows, [a, b], inputs({ gaiaAstrometry: rejectedFit() }),
    );
    expect(codes['promotion.existing.recurated.dmag-imputed']).toBe(1);
    expect(codes['promotion.existing.anchor-dimmed']).toBe(1);
    expect(b.absmag - a.absmag).toBeCloseTo(0.5, 6);
    expect(a.absmag).toBeCloseTo(1.0 + split, 6);
    const anchor = rewrites.get(a)!;
    expect(anchor.sizing.pass).toBe('anchor-dimmed');
    expect(anchor.sizing.radius.rSun).toBe(a.physicalRadius);
    expect(anchor.brightness).toEqual([{ pass: 'anchor-dimmed', absmag: a.absmag, members: [b.originKey] }]);
    const member = rewrites.get(b)!;
    expect(member.sizing.pass).toBe('anchor-re-split');
    expect(member.sizing.radius.rSun).toBe(b.physicalRadius);
    expect(member.brightness.map((c) => c.pass)).toEqual(['recurated', 'anchor-re-split']);
    expect(member.brightness[1]).toEqual({ pass: 'anchor-re-split', anchorIdx: 0, absmag: b.absmag });
  });

  it('leaves a member alone when Gaia stands behind its own fit', () => {
    const a = siriusA();
    const b = siriusB();
    const before = { x: b.x, absmag: b.absmag, motion: b.motion };
    const { codes } = promote(
      siriusRows(), [a, b], inputs({ gaiaAstrometry: acceptedFit() }),
    );
    expect(recuratedTotal(codes)).toBe(0);
    expect(b.x).toBe(before.x);
    expect(b.absmag).toBe(before.absmag);
    expect(b.motion).toBe(before.motion);
  });

  it('leaves a member alone when an independent tier placed it', () => {
    const a = siriusA();
    const b = makeStar({
      gaiaSourceId: SIRIUS_B_SOURCE, distVia: 'pair_member_parallax',
      absmag: 11.4666, spectDisplay: 'DA1.9',
      x: -0.494296, y: 2.476716, z: -0.75871,
    });
    const { codes } = promote(
      siriusRows(), [a, b], inputs({ gaiaAstrometry: rejectedFit() }),
    );
    expect(recuratedTotal(codes)).toBe(0);
    expect(b.absmag).toBe(11.4666);
  });

  it('leaves a member alone whose own measured place put it there, its pair\'s primary having none', () => {
    const rows = siriusRows();
    Object.assign(rows[0], { hip: null, astrometryVia: 'system_inherited' });
    Object.assign(rows[1], { astrometryVia: 'gaia_nss_systemic' });
    const b = siriusB();
    const x = b.x;
    const { codes } = promote(tracedTogether(rows), [b], inputs({ gaiaAstrometry: rejectedFit() }));
    expect(codes['promotion.adopted.own-id']).toBe(1);
    expect(recuratedTotal(codes)).toBe(0);
    expect(b.x).toBe(x);
  });

  it('leaves a member alone when no astrometry row answers for it', () => {
    const a = siriusA();
    const b = siriusB();
    const { codes } = promote(siriusRows(), [a, b], inputs());
    expect(recuratedTotal(codes)).toBe(0);
    expect(b.absmag).toBe(11.4666);
  });

  // 20450+1244 B: the row carries no gaia and no hip, so it mints
  // synth-20450+1244-B and only a same-as edge links it to a real source.
  const bridgedRows = () => [
    multiplesRow({
      systemId: '20450+1244-AB', comp: 'A', hip: 102398,
      x_pc: 68.494089, y_pc: -78.099838, z_pc: 23.461268, distPc: 106.496273,
      absmag: 3.271, orbitRole: 'primary',
      sepArcsec: 0.7, paDeg: 176.0, dmag: -0.58, magPri: 9.14, magSec: 8.56,
    }),
    multiplesRow({
      systemId: '20450+1244-AB', comp: 'B',
      x_pc: 58.362644, y_pc: -66.547695, z_pc: 19.991079, distPc: 90.7438,
      absmag: 3.271, photometryVia: 'system_inherited',
      orbitRole: 'secondary',
      sepArcsec: 0.7, paDeg: 176.0, dmag: -0.58, magPri: 9.14, magSec: 8.56,
    }),
  ];

  it('recognises a member through the SID same-as bridge and mints no twin', () => {
    const rows = bridgedRows();
    const anchor = makeStar({
      hip: 102398, absmag: 3.271,
      x: 68.494089, y: -78.099838, z: 23.461268,
    });
    const bridged = makeStar({
      gaiaSourceId: '1755189379660877312', absmag: 4.0,
      x: 58.362644, y: -66.547695, z: 19.991079,
    });
    const { newStars, codes } = promote(
      rows, [anchor, bridged], inputs({ synthGaiaBridges: new Map([['synth-20450+1244-B', '1755189379660877312']]) }),
    );
    expect(newStars).toHaveLength(0);
    expect(codes['promotion.adopted.sameas-bridge']).toBe(1);
    // Promotion amends no identifier: the record's designations stay the
    // manifest's, and the synth key reaches it through the addressing
    // sidecar instead (record-index/README.md).
    expect(bridged.syntheticId).toBeNull();
  });

  it('mints as before when no bridge names the synthetic key', () => {
    const rows = bridgedRows();
    const anchor = makeStar({
      hip: 102398, absmag: 3.271,
      x: 68.494089, y: -78.099838, z: 23.461268,
    });
    const { newStars, codes, rewrites } = promote(rows, [anchor], inputs());
    expect(codes['promotion.adopted.sameas-bridge']).toBe(0);
    expect(newStars).toHaveLength(1);
    const mint = rewrites.get(newStars[0])!;
    expect(mint.sizing.pass).toBe('mint');
    expect(mint.sizing.radius.rSun).toBe(newStars[0].physicalRadius);
    expect(mint.brightness).toEqual([]);
  });
});
