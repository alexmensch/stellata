import v8 from 'node:v8';
import { describe, it, expect } from 'vitest';
import { makeStar, moving } from './star-fixture';

import {
  FLAG_IS_SOL,
  NO_CONSTELLATION_INDEX,
  SOL_ABSOLUTE_V_MAGNITUDE,
  SOLAR_BV_FALLBACK,
} from '../../../src/catalog-format/record/catalog-pure';
import { SPECTRAL_UNKNOWN } from '../../../src/catalog-format/spectral/spectral-classify';
import type { ApsisRow } from '../../../src/catalog-format/record/catalog-pure';
import { GAIA_APSIS } from '../record/gaia-apsis-source';
import { avSolToStar, type DustGrid } from '../distance/dust/dust-deextinction-pure';
import { R_V } from '../../../src/astro-core/extinction/dust-raymarch-pure';
import { emptyDirectionSources, type DirectionSources } from '../distance/direction-cascade';
import { CATALOG_SCENE_EPOCH } from '../../../src/catalog-format/record/catalog-pure';
import { type GaiaAstrometryRow } from '../sources/gaia-astrometry-source';
import { calibratedGaiaRow } from '../sources/gaia-astrometry-fixture';
import type { CalibratedGaiaRow } from '../distance/gaia-calibration/calibrated-row-pure';
import { cns5Astrometry } from '../classic-ids/cns5-fixture';
import { TYCHO2_ICRS_EPOCH } from '../tycho2-parse';
import { emptySimbadValueIndex, type SimbadValueIndex } from '../simbad/simbad-values-parse';
import { angularSeparationArcsec, directionAtEpoch, unitVectorFromRaDec } from '../../../src/astro-core/equatorial-basis';
import type { GlieseIndex } from '../gliese-parse-pure';
import { glieseRow } from '../gliese-fixture';
import { tycho2Row } from '../tycho2-fixture';
import { CNS5 } from '../classic-ids/cns5-source';
import { SIMBAD_VALUES } from '../simbad/simbad-values-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import {
  MEMBERSHIP_MANIFEST,
  manifestRecord,
  type ManifestColumn,
  type ManifestRecord,
} from '../membership/membership-manifest-tsv';
import { CONSTELLATIONS, createConstellationAssignment, iauEdgeRecords } from './constellations/constellations';
import { STELLARIUM } from './constellations/stellarium-source';
import {
  PLACEMENT_CODES, placementLineageLines, shippedVelocityVia, type Placement,
} from '../distance/placement-lineage-pure';
import type { PlacementCounts } from '../distance/placement-counts-pure';
import { foldStageLines, type LineageLine } from '../lineage/lineage-row-pure';
import { MAX_DIST_PC, readStars, rowResolver, type MultiplicityFields, type NamingFields, type VariableFields, type WalkedStar } from './stars-parse';
import { CURATED_RECORDS } from '../record/curated-records';
import { BAILER_JONES, parseBailerJonesTsv } from '../distance/refinement/bailer-jones-source';
import { DUST_DIMMED_PUBLISHED } from './gcvs/dust-dimmed-source';
import { gcvsIndex, gcvsLights } from './gcvs/gcvs-index';
import { dustDimmedSources } from './gcvs/gcvs-light-pure';
import { parseGcvsMain } from './gcvs/gcvs-parse';
import { LMC_CENTRE_DEC_DEG, LMC_CENTRE_RA_HOURS } from '../distance/refinement/distance-overrides-pure';
import { AV_PER_EZGR } from '../../../src/astro-core/baker-constants';
import { PI_AQL, printedHipTable } from '../photometry/photometry-fixture';
import { GAIA_TYC_XMATCH } from './gaia-tyc-xmatch-source';
import type { BrightnessColour, DustStep } from '../photometry/brightness-colour-lineage-pure';

/** The walk, with placement's count block folded from the lines its outcomes write. */
const readStarsDiscarding = (
  manifest: Parameters<typeof readStars>[0], options: Parameters<typeof readStars>[1],
): ReturnType<typeof readStars> & { counts: PlacementCounts } => {
  const lines: LineageLine[] = [];
  const walked = readStars(manifest, options, (o) => lines.push(...placementLineageLines(o.placement)));
  return { ...walked, counts: foldStageLines(PLACEMENT_CODES, lines) };
};
const placement = (code: string): keyof PlacementCounts => `placement.${code}` as keyof PlacementCounts;

const CON_ASSIGNMENT = createConstellationAssignment(iauEdgeRecords(STELLARIUM.read()));
const BASE_OPTIONS = { conAssignment: CON_ASSIGNMENT, bailerJones: { source: BAILER_JONES, geometric: new Set<string>(), distPc: new Map<string, number>() } };
const conIndexOf = (code: string): number =>
  CONSTELLATIONS.findIndex((c) => c.code.toLowerCase() === code);

type ManifestRow = Partial<Record<ManifestColumn, string>>;

// Emitted through the shipped codec, so a column added or renamed in
// MANIFEST_COLUMNS fails here rather than silently shifting every cell.
function manifestRows(rows: readonly ManifestRow[]): ManifestRecord[] {
  const defaults: ManifestRow = { binding: 'none', term: 'primaries', origin_key: 'i259:1' };
  return MEMBERSHIP_MANIFEST.parse(MEMBERSHIP_MANIFEST.serialize(rows.map((row) => manifestRecord(
    (c) => row[c] ?? defaults[c] ?? '', (m) => { throw new Error(m); },
  ))));
}

// The manifest carries designations alone, so a fixture row needs a real
// source to be both placed and lit or the walk parks it. Tycho-2 serves both
// terms at once, and BT = VT puts the reduced Johnson V at exactly VT.
const ORIGIN_TYC = '1-1-1';
const RHO_AQL_TYC = '2-2-1';
// Distance inverts a parallax too, and Tycho-2 publishes none. Gliese is the
// one parallax tier the DIRECTION cascade never reads, so seeding it places
// the fixture rows without moving which tier resolves their position.
const ORIGIN_GL = '901';
const RHO_AQL_GL = '902';

function glieseParallaxes(
  rows: ReadonlyArray<{ gl: string; distPc: number }>,
): GlieseIndex {
  return {
    byKey: new Map(rows.map((r) => [r.gl, glieseRow(r.gl, {
      comp: /[A-Z]$/.exec(r.gl)?.[0] ?? '', parallax: { mas: 1000 / r.distPc, errMas: 0.001, trigonometric: true },
    })])),
    rowCount: rows.length,
  };
}

function tycho2Sources(
  rows: ReadonlyArray<{ tyc: string; raDeg: number; decDeg: number; vMag: number | null }>,
  overrides: Partial<DirectionSources> = {},
): DirectionSources {
  return {
    gaiaAstrometry: new Map(),
    hip2: new Map(),
    nss: new Map(),
    cns5: new Map(),
    tycho2: new Map(rows.map((r) => [r.tyc, tycho2Row(r.tyc, {
      raDeg: r.raDeg, decDeg: r.decDeg,
      pmRaMasyr: 0, pmDecMasyr: 0,
      btMag: r.vMag, vtMag: r.vMag,
    })])),
    ...overrides,
  };
}

// Placed at ra=0°, dec=0°, 100 pc → xyz=(100,0,0). V 10 at 100 pc is absmag 5.
const AT_ORIGIN_SIGHTLINE: ManifestRow = { tyc: ORIGIN_TYC, gl: ORIGIN_GL };
const AT_ORIGIN_DIRECTIONS = (): DirectionSources =>
  tycho2Sources([{ tyc: ORIGIN_TYC, raDeg: 0, decDeg: 0, vMag: 10.0 }]);

// Constant density everywhere (logRatio 0 collapses the exponential
// decode), so any sightline inside the cube accumulates non-zero A_V.
function uniformDustGrid(): DustGrid {
  return {
    gridSize: 2,
    boundsHalfPc: 200,
    densityMin: 0.01,
    logRatio: 0,
    avPerDensityPc: AV_PER_EZGR,
    voxelSizePc: 200,
    data: new Uint8Array(8).fill(255),
  };
}

describe('readStars build-time de-extinction of ci', () => {
  it('de-reddens an observed ci but never the solar fallback', () => {
    const grid = uniformDustGrid();
    const dust: (DustStep | null)[] = [];
    // The observed colour arrives through the printed I/239 tier — the one
    // measured colour a row with no Gaia source can reach.
    const { stars } = readStars(
      manifestRows([
        AT_ORIGIN_SIGHTLINE,
        { ...AT_ORIGIN_SIGHTLINE, hip: '11111' },
      ]),
      {
        ...BASE_OPTIONS,
        dustGrid: grid,
        hipBv: printedHipTable([[11111, 0.5]]),
        directions: AT_ORIGIN_DIRECTIONS(),
        gliese: glieseParallaxes([{ gl: ORIGIN_GL, distPc: 100 }]),
      },
      ({ brightness }) => dust.push(brightness?.kind === 'shipped' ? brightness.dust : null),
    );
    expect(stars).toHaveLength(2);
    const av = avSolToStar(grid, 100, 0, 0);
    // Lineage records the same A_V, and which of the two values it corrected.
    expect(dust).toEqual([{ av, ciDereddened: false }, { av, ciDereddened: true }]);
    expect(av).toBeGreaterThan(1); // the gate must have something to bite on

    const blank = stars.find((s) => s.hip === null)!;
    const observed = stars.find((s) => s.hip === 11111)!;
    // The fallback ci is already intrinsic — de-reddening it fabricates
    // a hot-blue colour on dusty sightlines.
    expect(blank.ci).toBe(SOLAR_BV_FALLBACK);
    // No tier classifies it either: the walk renders spectral `none` as unknown.
    expect(blank.spectral).toEqual(SPECTRAL_UNKNOWN);
    expect(blank.spectDisplay).toBeNull();
    expect(observed.ci).toBeCloseTo(0.5 - av / R_V, 12);
    // absmag is observed-convention on both rows and always de-extincts.
    expect(blank.absmag).toBeCloseTo(5.0 - av, 12);
    expect(observed.absmag).toBeCloseTo(5.0 - av, 12);
  });
});

describe('readStars Gaia source_id', () => {
  // The manifest justified each binding (/docs/catalog-driver.md#31-the-membership-rule).
  // Re-applying the G−V gate here would re-decide it against photometry the
  // manifest build already weighed, and a scrubbed source_id changes the
  // record's designation set — so every SID keyed on it moves.
  it('takes the manifest column even where the G−V gate would scrub it', () => {
    const sourceId = '5853498713190525696';
    const gaiaAstrometry = new Map<string, CalibratedGaiaRow>([
      [sourceId, calibratedGaiaRow({
        parallaxMas: 10, parallaxErrorMas: 0.1,
        pmraMasyr: 0, pmdecMasyr: 0, ruwe: 1, ipdFracMultiPeak: 0,
        gMag: 20.95,
      })],
    ]);
    const { stars } = readStarsDiscarding(
      manifestRows([{
        ...AT_ORIGIN_SIGHTLINE, gaia_source_id: sourceId,
      }]),
      {
        ...BASE_OPTIONS,
        bailerJones: { source: BAILER_JONES, geometric: new Set<string>(), distPc: new Map([[sourceId, 100]]) },
        // Gaia places it (outranking Tycho-2); Tycho-2 still has to light it,
        // since this Gaia row carries no BP/RP for the Riello 2021
        // (/data/papers/index.md#riello2021) transform.
        directions: tycho2Sources(
          [{ tyc: ORIGIN_TYC, raDeg: 0, decDeg: 0, vMag: 1.33 }],
          { gaiaAstrometry },
        ),
      },
    );
    expect(stars[0].gaiaSourceId).toBe(sourceId);
  });
});

describe('readStars defers a companion no parallax places to promotion', () => {
  const sourceId = '1001390591638167296';
  const walk = (companionGaiaSources: ReadonlySet<string>) => readStarsDiscarding(
    manifestRows([{ ...AT_ORIGIN_SIGHTLINE, gl: '', gaia_source_id: sourceId }]),
    {
      ...BASE_OPTIONS,
      directions: AT_ORIGIN_DIRECTIONS(),
      companionGaiaSources,
    },
  );

  it('neither parks nor ships a row whose Gaia source a companion carries as its own', () => {
    const { stars, stats, counts } = walk(new Set([sourceId]));
    expect(stars).toHaveLength(0);
    expect(stats.parked).toHaveLength(0);
    expect(counts[placement('deferred.binary-component')]).toBe(1);
    expect(counts[placement('park.no-parallax-published')]).toBe(0);
  });

  it('parks the same row when no companion carries its source', () => {
    const { stats, counts } = walk(new Set());
    expect(stats.parked.map((p) => p.reason)).toEqual(['no_parallax_published']);
    expect(counts[placement('deferred.binary-component')]).toBe(0);
  });

  it('defers a row whose only parallax was refused, and hands the refusal on (Izar B)', () => {
    const { stats, counts } = readStarsDiscarding(
      manifestRows([{ ...AT_ORIGIN_SIGHTLINE, hd: '129988', gaia_source_id: sourceId }]),
      {
        ...BASE_OPTIONS,
        directions: AT_ORIGIN_DIRECTIONS(),
        gliese: { byKey: new Map([[ORIGIN_GL, glieseRow(ORIGIN_GL, { parallax: { mas: 5, errMas: 50, trigonometric: true } })]]), rowCount: 1 },
        companionGaiaSources: new Set([sourceId]),
      },
    );
    expect(stats.parked).toHaveLength(0);
    expect(counts[placement('deferred.binary-component')]).toBe(1);
    expect(stats.deferred.get(sourceId)?.designations.hd).toBe(129988);
    expect(stats.refused).toEqual([{ gaiaSourceId: sourceId, hip: null, refusedPlxMas: [5], originKey: 'i259:1' }]);
  });
});

describe('readStars defers a record a same-as edge names as a companion', () => {
  const walk = (row: object, hd: number) => readStarsDiscarding(
    manifestRows([{ ...AT_ORIGIN_SIGHTLINE, hd: '137108', ...row }]),
    { ...BASE_OPTIONS, directions: AT_ORIGIN_DIRECTIONS(), bridgedCompanions: (of) => (of === hd ? 'synth-15232+3017-B' : undefined) },
  );

  it('whatever parallax reaches it, and hands on its identifiers under the synthetic key', () => {
    const { stars, stats, counts } = walk({}, 137108);
    expect(stars).toHaveLength(0);
    expect(stats.parked).toHaveLength(0);
    expect(counts[placement('deferred.bridged-component')]).toBe(1);
    expect(stats.deferred.get('synth-15232+3017-B')).toMatchObject({ designations: { hd: 137108 }, gaiaSourceId: null });
  });

  it('but not one no edge names, nor one with a Gaia source', () => {
    expect(walk({}, 1).counts[placement('deferred.bridged-component')]).toBe(0);
    expect(walk({ gaia_source_id: '5' }, 137108).counts[placement('deferred.bridged-component')]).toBe(0);
  });
});

describe('readStars record layout', () => {
  it('keeps a record in V8\'s fast layout once every later field group is attached', () => {
    v8.setFlagsFromString('--allow-natives-syntax');
    const isFast = new Function('o', 'return %HasFastProperties(o)') as (o: object) => boolean;
    const { stars: [star] } = readStarsDiscarding(manifestRows([AT_ORIGIN_SIGHTLINE]), {
      ...BASE_OPTIONS, directions: AT_ORIGIN_DIRECTIONS(), gliese: glieseParallaxes([{ gl: ORIGIN_GL, distPc: 100 }]),
    });
    const { desigCon, iauName, eponym, bayer, bayerSup, bayerComponent, gould, gouldHalf, aliases, companionIdx, periodDays, amplitudeMag, varType, gcvsEpochJd, pairComponent, gcvsName } = makeStar();
    const naming: NamingFields = { desigCon, iauName, eponym, bayer, bayerSup, bayerComponent, gould, gouldHalf, aliases };
    const multiplicity: MultiplicityFields = { companionIdx };
    const variable: VariableFields = { periodDays, amplitudeMag, varType, gcvsEpochJd, pairComponent, gcvsName };
    for (const group of [naming, multiplicity, variable]) Object.assign(star, group);
    expect(isFast(star)).toBe(true);
  });
});

describe('readStars manifest labels', () => {
  it('carries the alias lists and the cascade diagnostics onto the record', () => {
    const { stars } = readStarsDiscarding(
      manifestRows([{
        ...AT_ORIGIN_SIGHTLINE, hd: '100', hd_alt: '101|102', hr: '7', hr_alt: '8',
      }]),
      {
        ...BASE_OPTIONS,
        directions: AT_ORIGIN_DIRECTIONS(),
        gliese: glieseParallaxes([{ gl: ORIGIN_GL, distPc: 100 }]),
      },
    );
    expect(stars).toHaveLength(1);
    expect(stars[0]).toMatchObject({
      hd: 100, hdAlt: [101, 102], hr: 7, hrAlt: [8],
      plxVia: 'gliese_plx', distVia: 'gliese_plx',
    });
    expect(stars[0].plxDistPc).toBeCloseTo(100, 9);
  });

  it('parks a row no V tier lights, under its own record-parity reason', () => {
    const { stars, stats, counts } = readStarsDiscarding(
      manifestRows([{ ...AT_ORIGIN_SIGHTLINE, hd: '55' }]),
      {
        ...BASE_OPTIONS,
        directions: tycho2Sources([{ tyc: ORIGIN_TYC, raDeg: 0, decDeg: 0, vMag: null }]),
        gliese: glieseParallaxes([{ gl: ORIGIN_GL, distPc: 100 }]),
      },
    );
    expect(stars).toHaveLength(0);
    expect(stats.parked).toEqual([{
      tyc: ORIGIN_TYC, hip: null, hd: 55, gl: ORIGIN_GL, gaiaSourceId: null,
      reason: 'no_v_magnitude', originKey: 'i259:1',
    }]);
    expect(counts[placement('park.no-v-magnitude')]).toBe(1);
    expect(stats.placementDerived.distGliesePlx).toBe(0);
  });

  // The shipped cohort's shape: a HIP-only addition a bound sibling's parallax
  // places and printed HIP photometry lights, which no positional tier reaches.
  it('parks a row placed and lit but that no direction tier states', () => {
    const { stars, stats, counts } = readStarsDiscarding(
      manifestRows([{ hip: '4242', gl: ORIGIN_GL }]),
      {
        ...BASE_OPTIONS,
        directions: tycho2Sources([]),
        gliese: glieseParallaxes([{ gl: ORIGIN_GL, distPc: 100 }]),
        hipVMag: printedHipTable([[4242, 7.5]]),
      },
    );
    expect(stars).toHaveLength(0);
    expect(stats.parked).toEqual([{
      tyc: null, hip: 4242, hd: null, gl: ORIGIN_GL, gaiaSourceId: null,
      reason: 'no_position', originKey: 'i259:1',
    }]);
    expect(counts[placement('park.no-position')]).toBe(1);
  });

  // A park is counted once, in the park partition, and in none of the
  // cascades — which is what lets every cascade partition sum to the record
  // count, as claimed in ./README.md#per-row-pipeline.
  it('counts a park in the park partition alone', () => {
    const placements: Placement[] = [];
    const brightness: (BrightnessColour | null)[] = [];
    const lines: LineageLine[] = [];
    const { stars, stats } = readStars(
      manifestRows([
        { ...AT_ORIGIN_SIGHTLINE, hd: '55' },
        { hip: '4242', gl: ORIGIN_GL },
      ]),
      {
        ...BASE_OPTIONS,
        directions: tycho2Sources([{ tyc: ORIGIN_TYC, raDeg: 0, decDeg: 0, vMag: null }]),
        gliese: glieseParallaxes([{ gl: ORIGIN_GL, distPc: 100 }]),
        hipVMag: printedHipTable([[4242, 7.5]]),
      },
      (row) => {
        placements.push(row.placement);
        brightness.push(row.brightness);
        lines.push(...placementLineageLines(row.placement));
      },
    );
    expect(stars).toHaveLength(0);
    const counts = foldStageLines(PLACEMENT_CODES, lines);
    const sumOf = (group: string): number => Object.entries(counts)
      .filter(([code]) => code.startsWith(placement(group)))
      .reduce((n, [, k]) => n + k, 0);
    expect(sumOf('park.')).toBe(stats.parked.length);
    expect(sumOf('rv.')).toBe(stars.length);
    expect(Object.values(stats.placementDerived).reduce((a, b) => a + b, 0)).toBe(0);
    expect(placements.map((p) => p.kind)).toEqual(['parked-no-v', 'parked-no-position']);
    expect(placements).toHaveLength(stats.total);
    // Both rows reached V, so both carry the V cascade's outcome; neither got further.
    expect(brightness.map((b) => (b?.kind === 'v-only' ? b.v.via : b?.kind))).toEqual(['none', 'printed_hip']);
  });

  it('resolves one row to the record readStars ships, its placement and brightness beside it', () => {
    const options = {
      ...BASE_OPTIONS,
      directions: AT_ORIGIN_DIRECTIONS(),
      gliese: glieseParallaxes([{ gl: ORIGIN_GL, distPc: 100 }]),
    };
    const [row] = manifestRows([AT_ORIGIN_SIGHTLINE]);
    const outcome = rowResolver(options)(row);
    expect(outcome.kind).toBe('shipped');
    if (outcome.kind !== 'shipped') return;
    expect(outcome.star).toEqual(readStarsDiscarding([row], options).stars[0]);
    expect(outcome.placement.kind).toBe('placed');
    expect(outcome.brightness.v.via).toBe('tycho2');
    expect(shippedVelocityVia(outcome.placement)).toBe('tycho2_pm');
    expect(outcome.size).toMatchObject({ key: row.originKey, apsis: null, classEvidence: [] });
    expect(outcome.size.radius.rSun).toBe(outcome.star.physicalRadius);
  });

  it('hands on the radius route its Apsis Teff took, the solution it refused, and the class\'s rows', () => {
    const sourceId = '4000000000000000042';
    const apsisRow: ApsisRow = {
      teffGspphot: 1500, loggGspphot: null, mhGspphot: null, azeroGspphot: null,
      teffGspspec: 5150, loggGspspec: null, mhGspspec: null, spectraltypeEsphs: 'K',
    };
    const [row] = manifestRows([{ ...AT_ORIGIN_SIGHTLINE, gaia_source_id: sourceId }]);
    const outcome = rowResolver({
      ...BASE_OPTIONS,
      directions: AT_ORIGIN_DIRECTIONS(),
      gliese: glieseParallaxes([{ gl: ORIGIN_GL, distPc: 100 }]),
      apsisMap: new Map([[sourceId, apsisRow]]),
    })(row);
    if (outcome.kind !== 'shipped') throw new Error(`expected a shipped row, got ${outcome.kind}`);
    const apsisRef = sourceRowRef(GAIA_APSIS, sourceId);
    expect(outcome.size.radius).toMatchObject({ route: 'apsis-teff', teff: { kelvin: 5150, solution: 'gspspec' } });
    expect(outcome.size.radius.rSun).toBe(outcome.star.physicalRadius);
    expect(outcome.size.apsis).toEqual({ ref: apsisRef, outOfWindow: ['gspphot'] });
    expect(outcome.brightness.spectral.via).toBe('gspspec');
    expect(outcome.size.classEvidence).toEqual([apsisRef]);
  });

  it('counts a row inside the LMC cone as a candidate even where the PM gate refuses it', () => {
    const { counts } = readStarsDiscarding(manifestRows([AT_ORIGIN_SIGHTLINE]), {
      ...BASE_OPTIONS,
      directions: tycho2Sources([{
        tyc: ORIGIN_TYC, raDeg: LMC_CENTRE_RA_HOURS * 15, decDeg: LMC_CENTRE_DEC_DEG, vMag: 10,
      }]),
      gliese: glieseParallaxes([{ gl: ORIGIN_GL, distPc: 100 }]),
    });
    expect(counts[placement('distance.lmc-refused-pm-outside-gate')]).toBe(1);
    expect(counts[placement('distance.lmc-kinematic')]).toBe(0);
  });

  it('fails the walk on a row the overrides leave past MAX_DIST_PC, naming it', () => {
    expect(() => readStarsDiscarding(
      manifestRows([{ ...AT_ORIGIN_SIGHTLINE, origin_key: 'i259:77' }]),
      {
        ...BASE_OPTIONS,
        directions: AT_ORIGIN_DIRECTIONS(),
        gliese: glieseParallaxes([{ gl: ORIGIN_GL, distPc: MAX_DIST_PC + 1 }]),
      },
    )).toThrow(/i259:77 .* via gliese_plx, past MAX_DIST_PC/);
  });
});

describe('readStars constellation assignment', () => {
  // ra=20h14m16.6s / dec=+15°11'51" — ρ Aql, whose 1992 boundary crossing by
  // proper motion is the whole reason the two constellations are separate
  // fields. See /src/astro-core/iau-geometry/README.md#ρ-aquilae.
  const RHO_AQL: ManifestRow = {
    flam: '67 Aql', hip: '99742', hd: '192425', hr: '7724',
    tyc: RHO_AQL_TYC, gl: RHO_AQL_GL,
  };
  // 20.23796 h × 15 = 303.5694°.
  const RHO_AQL_DIRECTIONS = (): DirectionSources => tycho2Sources([
    { tyc: RHO_AQL_TYC, raDeg: 303.5694, decDeg: 15.1975, vMag: 4.94 },
    { tyc: ORIGIN_TYC, raDeg: 0, decDeg: 0, vMag: 10.0 },
  ]);
  const RHO_AQL_GLIESE = (): GlieseIndex => glieseParallaxes([
    { gl: RHO_AQL_GL, distPc: 46.5 },
    { gl: ORIGIN_GL, distPc: 100 },
  ]);

  it('resolves byte 34 positionally', () => {
    const { stars } = readStarsDiscarding(
      manifestRows([RHO_AQL]),
      { ...BASE_OPTIONS, directions: RHO_AQL_DIRECTIONS(), gliese: RHO_AQL_GLIESE() },
    );
    expect(stars).toHaveLength(1);
    expect(stars[0].conIndex).toBe(conIndexOf('del'));
  });

  it('carries no naming field — the manifest has no editorial constellation cell, and the naming step attaches them', () => {
    const { stars } = readStarsDiscarding(
      manifestRows([RHO_AQL, AT_ORIGIN_SIGHTLINE]),
      { ...BASE_OPTIONS, directions: RHO_AQL_DIRECTIONS(), gliese: RHO_AQL_GLIESE() },
    );
    expect(stars.map((s) => 'desigCon' in s || 'bayer' in s || 'aliases' in s)).toEqual([false, false]);
  });

  it('leaves Sol unclassified — the origin has no sky direction', () => {
    const { stars } = readStarsDiscarding(
      manifestRows([{ term: 'sol' }]),
      { ...BASE_OPTIONS, curatedRecords: CURATED_RECORDS },
    );
    expect(stars).toHaveLength(1);
    expect(stars[0].conIndex).toBe(NO_CONSTELLATION_INDEX);
    expect(stars[0]).toMatchObject({ plxDistPc: null, plxVia: 'curated', distVia: 'curated' });
  });

  it('builds Sol from its curated record alone: origin, at rest, G2V, every tier curated', () => {
    const { stars, stats, counts } = readStarsDiscarding(
      manifestRows([{ term: 'sol' }]),
      { ...BASE_OPTIONS, curatedRecords: CURATED_RECORDS },
    );
    expect(stars[0]).toMatchObject({
      x: 0, y: 0, z: 0, motion: moving(0),
      absmag: SOL_ABSOLUTE_V_MAGNITUDE, spectDisplay: 'G2V', vVia: 'curated',
    });
    expect(stars[0].flags & FLAG_IS_SOL).toBe(FLAG_IS_SOL);
    expect(counts[placement('direction.curated')]).toBe(1);
    expect(stats.placementDerived).toMatchObject({ distCurated: 1, velocityZero: 1, velocityRvApplied: 0 });
    expect(Object.entries(counts).filter(([code, n]) => code.includes('.pm-rescue.') && n > 0)).toEqual([]);
  });

  it('parks Sol where no curated record answers for it', () => {
    const { stars, stats } = readStarsDiscarding(manifestRows([{ term: 'sol' }]), BASE_OPTIONS);
    expect(stars).toEqual([]);
    expect(stats.parked).toHaveLength(1);
  });
});

// resolvePmRescue is pinned in isolation by ../distance/pm-rescue/. What these
// pin is the wiring readStars owns and no unit test reaches: which rows enter
// the cascade at all, the 2p condition it hands them, and the velocityVia the
// route is re-credited to.
describe('readStars PM rescue', () => {
  const RESCUE_TYC = '3-3-1';
  const SOURCE_ID = '756853643638639104';
  const GJ = 'Gl 423A';
  // The rescue cohort is 2p rows, which is exactly the cohort the parallax
  // cascade parks: Gaia fitted no parallax and Tycho-2 publishes none, so
  // without an owned one these rows build no record at all and there is no
  // motion left to assert on. Gliese supplies it — the one parallax tier the
  // DIRECTION cascade never reads, so which tier resolves the position and
  // which the motion are both untouched.
  const RESCUE_GL = '903';
  const PARALLAXES = glieseParallaxes([
    { gl: RESCUE_GL, distPc: 100 }, { gl: '423A', distPc: 100 },
  ]);
  // ξ UMa's Tycho-2 mean motion, on a record whose Gaia row fitted a place but
  // no motion — the shipped cohort's dominant shape.
  const TYCHO2_PM = { pmRaMasyr: -453.7, pmDecMasyr: -591.4 };
  const GAIA_EDR3 = '2020yCat.1350....0G';
  const CNS5_REF = sourceRowRef(CNS5, 1);

  const MANIFEST_ROW: ManifestRow = {
    tyc: RESCUE_TYC, gl: RESCUE_GL,
  };

  // Tycho-2 serves V here as it does for the AT_ORIGIN rows above; `pm` is
  // what each case varies. A null PM is the pflag='X' shape — a position with
  // no mean solution behind it.
  function sources(
    pm: { pmRaMasyr: number | null; pmDecMasyr: number | null },
    overrides: Partial<DirectionSources> = {},
  ): DirectionSources {
    return {
      gaiaAstrometry: new Map(),
      hip2: new Map(),
      nss: new Map(),
      cns5: new Map(),
      tycho2: new Map([[RESCUE_TYC, tycho2Row(RESCUE_TYC, {
        pmRaMasyr: pm.pmRaMasyr, pmDecMasyr: pm.pmDecMasyr,
        btMag: 10, vtMag: 10,
      })]]),
      ...overrides,
    };
  }

  const gaiaRow = (overrides: Partial<GaiaAstrometryRow> = {}) =>
    new Map([[SOURCE_ID, calibratedGaiaRow(overrides)]]);

  const speed = ({ motion }: Pick<WalkedStar, 'motion'>): number =>
    Math.hypot(motion.x, motion.y, motion.z);

  it('rescues a 2p row off its own TYC, and credits Tycho-2 not the tier', () => {
    const { stars, stats, counts } = readStarsDiscarding(
      manifestRows([{ ...MANIFEST_ROW, gaia_source_id: SOURCE_ID }]),
      {
        ...BASE_OPTIONS,
        gliese: PARALLAXES,
        directions: sources(TYCHO2_PM, { gaiaAstrometry: gaiaRow() }),
      },
    );
    // The position still comes from the Gaia anchor — only the motion is
    // re-keyed.
    expect(counts[placement('direction.gaia-2p')]).toBe(1);
    expect(counts[placement('pm-rescue.tycho2')]).toBe(1);
    expect(stats.placementDerived.velocityTycho2Pm).toBe(1);
    expect(stats.placementDerived.velocityZero).toBe(0);
    expect(speed(stars[0])).toBeGreaterThan(0);
  });

  it('ships static where the cascade reaches nothing — the control', () => {
    const { stars, stats, counts } = readStarsDiscarding(
      manifestRows([{ ...MANIFEST_ROW, gaia_source_id: SOURCE_ID }]),
      {
        ...BASE_OPTIONS,
        gliese: PARALLAXES,
        directions: sources(
          { pmRaMasyr: null, pmDecMasyr: null },
          { gaiaAstrometry: gaiaRow() },
        ),
      },
    );
    expect(counts[placement('pm-rescue.none.unreached')]).toBe(1);
    expect(stats.placementDerived.velocityZero).toBe(1);
    expect(speed(stars[0])).toBe(0);
  });

  it('never enters the cascade where the tier states its own motion', () => {
    const { stats, counts } = readStarsDiscarding(
      manifestRows([{ ...MANIFEST_ROW, gaia_source_id: SOURCE_ID }]),
      {
        ...BASE_OPTIONS,
        bailerJones: { source: BAILER_JONES, geometric: new Set<string>(), distPc: new Map([[SOURCE_ID, 20]]) },
        gliese: PARALLAXES,
        directions: sources(TYCHO2_PM, {
          gaiaAstrometry: gaiaRow({
            parallaxMas: 50, pmraMasyr: 100, pmdecMasyr: -100,
          }),
        }),
      },
    );
    expect(stats.placementDerived.velocityGaiaPm).toBe(1);
    // Every rescue bucket empty: a 5p row must not reach the cascade at all,
    // or Tycho-2's blend motion would displace Gaia's own converged fit.
    expect(Object.entries(counts).filter(([code, n]) => code.includes('.pm-rescue.') && n > 0)).toEqual([]);
  });

  it("refuses a Gaia-bibcoded motion on the record's OWN 2p solution", () => {
    const { stars, counts } = readStarsDiscarding(
      manifestRows([{ ...MANIFEST_ROW, gaia_source_id: SOURCE_ID, gl: GJ }]),
      {
        ...BASE_OPTIONS,
        gliese: PARALLAXES,
        directions: sources({ pmRaMasyr: null, pmDecMasyr: null }, {
          gaiaAstrometry: gaiaRow(),
          cns5: new Map([['423A', cns5Astrometry({
            pm: { pmRaMasyr: 50, pmDecMasyr: -20, bibcode: GAIA_EDR3, ref: CNS5_REF },
          })]]),
        }),
      },
    );
    expect(counts[placement('pm-rescue.none.gaia-release-refused')]).toBe(1);
    expect(speed(stars[0])).toBe(0);
  });

  it('takes that same motion where no Gaia fit stands behind the record', () => {
    // Identical to the case above but for the absent Gaia row, which is the
    // whole of the difference: with no fit to distrust the citation is
    // ordinary. Inverting the predicate would strip the motion from these.
    const { stars, stats, counts } = readStarsDiscarding(
      manifestRows([{ ...MANIFEST_ROW, gl: GJ }]),
      {
        ...BASE_OPTIONS,
        gliese: PARALLAXES,
        directions: sources({ pmRaMasyr: null, pmDecMasyr: null }, {
          cns5: new Map([['423A', cns5Astrometry({
            pm: { pmRaMasyr: 50, pmDecMasyr: -20, bibcode: GAIA_EDR3, ref: CNS5_REF },
          })]]),
        }),
      },
    );
    expect(counts[placement('direction.tycho2.mean')]).toBe(1);
    expect(counts[placement('pm-rescue.cns5')]).toBe(1);
    expect(stats.placementDerived.velocityCns5Pm).toBe(1);
    expect(speed(stars[0])).toBeGreaterThan(0);
  });
});

describe('readStars advances the position on a rescued PM', () => {
  // TYC 1269-128-1 (HD 285742), the largest of the three movers, on its real
  // numbers: Tycho-2 supplement 1 states a J2000 cell and no PM, so the
  // direction tier wins on rank while the motion comes from SIMBAD. The unit
  // pins live in ../distance/direction-cascade.test.ts; this one is the wiring,
  // which is the half that ships the position.
  const NO_MEAN_TYC = '1269-128-1';
  // Same reason as the rescue suite above: a 2p row with no owned parallax
  // parks, so Gliese states the distance the position assertions measure at.
  const NO_MEAN_GL = '904';
  const OBSERVED_RA = 66.25076035;
  const OBSERVED_DEC = 16.9849519;
  const RESCUED_PMRA = 91.121;
  const RESCUED_PMDEC = -24.707;
  const DIST_PC = 52.6;

  const SIMBAD_REF = sourceRowRef(SIMBAD_VALUES, 1);

  const simbadPmOnly = (): SimbadValueIndex => ({
    ...emptySimbadValueIndex(),
    rowCount: 1,
    byTyc: new Map([[NO_MEAN_TYC, {
      rv: null,
      parallax: null,
      astrometry: {
        raDeg: OBSERVED_RA, decDeg: OBSERVED_DEC,
        cooBibcode: '2020yCat.1350....0G',
        pm: {
          pmRaMasyr: RESCUED_PMRA, pmDecMasyr: RESCUED_PMDEC,
          bibcode: '2020yCat.1350....0G',
          ref: SIMBAD_REF,
        },
        ref: SIMBAD_REF,
      },
    }]]),
  });

  const built = (): ReturnType<typeof readStarsDiscarding> => readStarsDiscarding(
    manifestRows([{ tyc: NO_MEAN_TYC, gl: NO_MEAN_GL }]),
    {
      ...BASE_OPTIONS,
      simbadValues: simbadPmOnly(),
      gliese: glieseParallaxes([{ gl: NO_MEAN_GL, distPc: DIST_PC }]),
      directions: {
        gaiaAstrometry: new Map(),
        hip2: new Map(),
        nss: new Map(),
        cns5: new Map(),
        tycho2: new Map([[NO_MEAN_TYC, tycho2Row(NO_MEAN_TYC, {
          raDeg: OBSERVED_RA, decDeg: OBSERVED_DEC, mean: null,
          btMag: 10.0, vtMag: 10.0,
        })]]),
      },
    },
  );

  it('routes the row through the rescue and credits SIMBAD for the motion', () => {
    const { stars, stats, counts } = built();
    expect(stars).toHaveLength(1);
    expect(counts[placement('direction.tycho2.observed')]).toBe(1);
    expect(counts[placement('pm-rescue.simbad')]).toBe(1);
    expect(stats.placementDerived.velocitySimbadPm).toBe(1);
  });

  it('ships the advanced place, 2.337″ off the unpropagated observed cell', () => {
    // The assertion with teeth: drop the positionOnMotion call in stars-parse and
    // the record lands on the raw observed cell, which is what the second
    // expectation measures the distance to. 24.75 yr of this star's motion,
    // since a row with no mean solution states its position at J1991.25.
    const star = built().stars[0];
    const shipped = {
      x: star.x / DIST_PC, y: star.y / DIST_PC, z: star.z / DIST_PC,
    };
    const advanced = directionAtEpoch(
      { raDeg: OBSERVED_RA, decDeg: OBSERVED_DEC }, { pmRaMasyr: RESCUED_PMRA, pmDecMasyr: RESCUED_PMDEC },
      TYCHO2_ICRS_EPOCH, CATALOG_SCENE_EPOCH,
    );
    expect(angularSeparationArcsec(shipped, advanced)).toBeCloseTo(0, 6);
    expect(angularSeparationArcsec(shipped, unitVectorFromRaDec(OBSERVED_RA, OBSERVED_DEC)))
      .toBeCloseTo(2.3367, 3);
  });

  it('carries the same motion into the velocity it carried into the position', () => {
    // One motion, both terms: the tangential velocity direction must agree with
    // the direction the position moved in.
    const star = built().stars[0];
    const speed = Math.hypot(star.motion.x, star.motion.y, star.motion.z);
    expect(speed).toBeGreaterThan(0);
    const moved = {
      x: star.x / DIST_PC - unitVectorFromRaDec(OBSERVED_RA, OBSERVED_DEC).x,
      y: star.y / DIST_PC - unitVectorFromRaDec(OBSERVED_RA, OBSERVED_DEC).y,
      z: star.z / DIST_PC - unitVectorFromRaDec(OBSERVED_RA, OBSERVED_DEC).z,
    };
    const movedNorm = Math.hypot(moved.x, moved.y, moved.z);
    const cos = (moved.x * star.motion.x + moved.y * star.motion.y + moved.z * star.motion.z)
      / (movedNorm * speed);
    expect(cos).toBeCloseTo(1, 6);
  });
});

describe('the walk\'s colour for a star whose Gaia colour mixes in its neighbour (pi Aql B)', () => {
  const SOURCE = '4304528683497202688';
  const TYC = '1066-3553-1';
  const { gMag, bpMag, rpMag } = PI_AQL.B.gaia;
  const shipped = (row: ManifestRow, matched: boolean) => {
    const [record] = manifestRows([{ gaia_source_id: SOURCE, gl: ORIGIN_GL, ...row }]);
    const outcome = rowResolver({
      ...BASE_OPTIONS,
      gliese: glieseParallaxes([{ gl: ORIGIN_GL, distPc: 100 }]),
      directions: tycho2Sources([], {
        gaiaAstrometry: new Map([[SOURCE, calibratedGaiaRow({ gMag, bpMag, rpMag })]]),
        tycho2: new Map([[TYC, PI_AQL.B.tycho2]]),
      }),
      matchedTycs: matched ? new Map([[SOURCE, { tyc: TYC, ref: sourceRowRef(GAIA_TYC_XMATCH, TYC) }]]) : new Map(),
    })(record);
    const { brightness } = outcome;
    if (brightness?.kind !== 'shipped' || brightness.v.via !== 'gaia_riello' || brightness.ci.via !== 'gaia_relation') throw new Error(outcome.kind);
    return [brightness.v.value.tycho2Weight !== null, brightness.ci.value.tycho2Weight !== null];
  };

  it('takes in Tycho-2\'s, by the record\'s own TYC or by its source\'s match', () => {
    expect(shipped({ tyc: TYC }, false)).toEqual([true, true]);
    expect(shipped({}, true)).toEqual([true, true]);
    expect(shipped({}, false)).toEqual([false, false]);
  });
});

describe('the walk\'s V, colour and distance for a dust-dimmed star', () => {
  const GCVS_ROWS = [
    "270001 |R     CrB *|154834.41 +280924.3 |RCB       |  5.71   |  14.8      |            |V |            |     |                    |     |C0,0(F8pep)      |",
    "710171 |FG    Sge *|201156.06 +202004.4 |*         |  9.45   |  13.6      |            |B |            |     |                    |     |B4Ieq-K2Ib       |",
    "790011 |RS    Tel *|181851.22 -463253.4 |RCB       |  9.0    |  15.34     |            |V |            |     |                    |     |C(R4)            |",
  ].join('\n');
  const STARS = {
    'R CrB': { source: '1224565824009709312', hip: 77442, gMag: 8.835418, bpMag: 9.950818, rpMag: 8.272138, hipV: 5.89, hipBv: 0.608, posterior: '735.740\t953.266' },
    'FG Sge': { source: '1828750899461025408', hip: 99527, gMag: 19.336664, bpMag: 19.58774, rpMag: 17.373682, hipV: 9.24, hipBv: 1.91, posterior: '2277.677\t1397.233' },
    'RS Tel': { source: '6707783376335850624', hip: 89739, gMag: 9.894685, bpMag: 10.329651, rpMag: 9.357458, hipV: 10.67, hipBv: 2.1, posterior: '4970.968\t4852.511' },
  };
  const PUBLISHED = new Map([...DUST_DIMMED_PUBLISHED.read()].filter(([name]) => name in STARS));
  const shipped = (name: keyof typeof STARS, gcvsRows: string, published: typeof PUBLISHED = new Map()) => {
    const { source, hip, gMag, bpMag, rpMag, hipV, hipBv, posterior } = STARS[name];
    const records = manifestRows([{ gaia_source_id: source, hip: String(hip) }]);
    const gcvs = gcvsIndex(parseGcvsMain(gcvsRows), { byHip: new Map([[hip, name]]), byHd: new Map(), byGaia: new Map() }, published, emptyDirectionSources());
    const outcome = rowResolver({
      ...BASE_OPTIONS, gcvs, hipVMag: printedHipTable([[hip, hipV]]), hipBv: printedHipTable([[hip, hipBv]]),
      bailerJones: parseBailerJonesTsv(
        `source_id\tr_med_geo\tr_med_photogeo\n${source}\t${posterior}\n`, BAILER_JONES, dustDimmedSources(gcvsLights(records, gcvs)),
      ),
      directions: tycho2Sources([], { gaiaAstrometry: new Map([[source, calibratedGaiaRow({ parallaxMas: 1, gMag, bpMag, rpMag })]]) }),
    })(records[0]);
    if (outcome.kind !== 'shipped' || outcome.brightness.ci.via === 'none') throw new Error(outcome.kind);
    const { v, ci } = outcome.brightness;
    return { teffK: outcome.star.publishedTeffK, sized: outcome.size.radius.route, vVia: v.via, v: v.value.vMag, ciVia: ci.via, ci: ci.value.bMinusV, pc: outcome.facts.distPc };
  };

  it('are the star\'s own, a published value first', () => {
    expect(shipped('R CrB', GCVS_ROWS, PUBLISHED)).toEqual({ teffK: 6750, sized: 'published-teff', vVia: 'published', v: 5.8, ciVia: 'printed_hip_bv', ci: 0.608, pc: 1250 });
    expect(shipped('R CrB', GCVS_ROWS)).toEqual({ teffK: null, sized: 'class-teff', vVia: 'gcvs_max', v: 5.71, ciVia: 'printed_hip_bv', ci: 0.608, pc: 735.74 });
    expect(shipped('FG Sge', GCVS_ROWS, PUBLISHED)).toEqual({ teffK: 5500, sized: 'published-teff', vVia: 'printed_hip', v: 9.24, ciVia: 'printed_hip_bv', ci: 1.91, pc: 2277.677 });
    expect(shipped('RS Tel', GCVS_ROWS, PUBLISHED)).toEqual({ teffK: 6750, sized: 'published-teff', vVia: 'gcvs_max', v: 9, ciVia: 'gaia_relation', ci: expect.closeTo(0.734, 3), pc: 4970.968 });
  });

  it('are Gaia\'s where GCVS gives the same star any other type', () => {
    for (const type of ['SDOR', 'INSA', 'SRB']) {
      expect(shipped('R CrB', GCVS_ROWS.replace('RCB   ', type.padEnd(6))), type).toMatchObject({ vVia: 'gaia_riello', ciVia: 'gaia_relation', pc: 953.266 });
    }
  });
});
