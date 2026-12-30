import { describe, expect, it } from 'vitest';

import { HIP2 } from '../../catalog/sources/hip2-source';
import { ATHYG_CLASSIC_IDS } from '../../catalog/spine/athyg-classic-ids-source';
import { invariantViolations } from '../../catalog/lineage/invariants/lineage-invariant-pure';
import { sortLineageLines, stageLineageText } from '../../catalog/lineage/lineage-row-pure';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { wdsPair } from '../../wds/wds-fixture';
import { athygRow } from '../load/load-fixture';
import type { DecomposedPair } from '../resolve/components-pure';
import { astrometryMap, decomposed, type Side } from '../resolve/resolve-fixture';
import { GAIA_ASTROMETRY } from '../../catalog/sources/gaia-astrometry-source';
import { gaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-fixture';
import { EL_BADRY_FIT_MIN_SEPARATION_ARCSEC } from '../../catalog/distance/gaia-calibration/error-inflation-pure';
import {
  ASTROMETRY_CODES, ASTROMETRY_INVARIANTS, astrometryCounts, astrometryLineageLines, astrometryLineageRows,
} from './astrometry-lineage-pure';
import { measured } from './astrometry-fixture';
import { UNRESOLVED_ASTROMETRY, type ComponentAstrometry, type PairAstrometry } from './routes-pure';

const W = '12345+6789';
const WIDE_RHO_ARCSEC = 10;

function stage3(
  rows: readonly (readonly [string, Side, ComponentAstrometry, Side, ComponentAstrometry])[], claimedHip?: number, wdsId = W, rhoLast = WIDE_RHO_ARCSEC,
) {
  const pairs: DecomposedPair[] = [];
  const astrometry = new Map<DecomposedPair, PairAstrometry>();
  for (const [components, primary, a, secondary, b] of rows) {
    const p = decomposed(wdsPair({ wdsId, components, rhoLast }), { primary, secondary });
    pairs.push(p);
    astrometry.set(p, { primary: a, secondary: b });
  }
  const siblingClaimed = claimedHip === undefined ? [] : [{ component: pairs[0].secondary, hip: claimedHip }];
  return { pairs, astrometry, siblingClaimed };
}

const hip2 = measured({ astrometryVia: 'hip2_long_baseline', parallaxVia: 'hip2_parallax', from: [sourceRowRef(HIP2, 32349)] });

const NONE = astrometryMap([]);

describe('astrometryLineageRows', () => {
  it('writes each component\'s route under its multiples.tsv row, citing the row it read', () => {
    const r = stage3([['AB', { gaiaSourceId: '42' }, measured(), { hip: 32349 }, hip2]]);
    expect([...astrometryLineageRows(r, NONE)].map((row) => [row.key, row.code, row.params, row.evidence.join('|')])).toEqual([
      [`multiples:${W}-AB/A`, 'astrometry.route.gaia-5p', '{"gaia":"42"}', 'gaia-dr3-astrometry:1'],
      [`multiples:${W}-AB/A`, 'astrometry.parallax.gaia-dr3-inversion', '{"gaia":"42"}', 'gaia-dr3-astrometry:1'],
      [`multiples:${W}-AB/B`, 'astrometry.route.hip2-long-baseline', '{"hip":"hip:32349"}', 'i311:32349'],
      [`multiples:${W}-AB/B`, 'astrometry.parallax.hip2-parallax', '{"hip":"hip:32349"}', 'i311:32349'],
    ]);
  });

  it('names each parallax passed over with its tier and row, and no source where none answered', () => {
    const ref = sourceRowRef(HIP2, 5165);
    const refused = measured({
      parallaxMas: null, parallaxErrorMas: null, parallaxVia: null,
      parallaxRefusals: [{ tier: 'hip2_parallax', reason: 'below_sn_floor', mas: 0.12, ref }],
    });
    const r = stage3([['AB', { hip: 5165 }, refused, {}, UNRESOLVED_ASTROMETRY]]);
    expect([...astrometryLineageRows(r, NONE)].filter((x) => x.code.includes('.parallax.')).map((x) => [x.role, x.code, x.params, x.evidence.join('|')]))
      .toEqual([['refused', 'astrometry.parallax.refused.below-sn-floor', '{"hip":"hip:5165","tier":"hip2_parallax"}', 'i311:5165']]);
  });

  it('splits unresolved by whether the component binds anything, and names the AT-HYG row it binds', () => {
    const row = athygRow({ ref: sourceRowRef(ATHYG_CLASSIC_IDS, 7) });
    const r = stage3([['AB', {}, UNRESOLVED_ASTROMETRY, { athygRow: row }, UNRESOLVED_ASTROMETRY]], 5);
    expect([...astrometryLineageRows(r, NONE)].map((x) => [x.key, x.role, x.code, x.params])).toEqual([
      [`multiples:${W}-AB/A`, 'outcome', 'astrometry.route.unresolved.nothing-bound', ''],
      [`multiples:${W}-AB/B`, 'outcome', 'astrometry.route.unresolved.identifier-bound', '{"athyg":"athyg:7"}'],
      [`multiples:${W}-AB/B`, 'refused', 'astrometry.refused.athyg-match-sibling-claimed', '{"hip":"hip:5"}'],
    ]);
  });

  it('writes lines the stage writer accepts', () => {
    const r = stage3([['AB', { gaiaSourceId: '42' }, measured(), {}, UNRESOLVED_ASTROMETRY]], 5);
    expect(() => stageLineageText(ASTROMETRY_CODES, sortLineageLines(astrometryLineageLines(r, NONE)))).not.toThrow();
  });
});

describe('calibration rows', () => {
  const calibrationRows = (r: ReturnType<typeof stage3>, rows: Parameters<typeof astrometryMap>[0]) =>
    [...astrometryLineageRows(r, astrometryMap(rows))].filter((x) => x.code.startsWith('astrometry.calibration.'))
      .map((x) => [x.key, x.code, x.params, x.evidence.join('|')]);
  const gaia = (sourceId: string, o: Parameters<typeof gaiaAstrometryRow>[0]) =>
    gaiaAstrometryRow({ ref: sourceRowRef(GAIA_ASTROMETRY, sourceId), parallaxErrorMas: 0.02, ...o });

  it('records the zero-point and inflation of a well-fitted, isolated source, whatever route the component took', () => {
    const r = stage3([['AB', { gaiaSourceId: '42' }, hip2, {}, UNRESOLVED_ASTROMETRY]]);
    expect(calibrationRows(r, [gaia('42', { parallaxMas: 10, gMag: 13.1, ruwe: 1.0 })])).toEqual([
      [`multiples:${W}-AB/A`, 'astrometry.calibration.zero-point.applied', '{"gaia":"42","zero_point_mas":"-0.0434"}', 'gaia-dr3-astrometry:42'],
      [`multiples:${W}-AB/A`, 'astrometry.calibration.inflation.applied', '{"gaia":"42","factor":"1.2505"}', 'gaia-dr3-astrometry:42'],
    ]);
  });

  it('marks the inflation a lower limit outside the fit\'s sample, and names each step left as published', () => {
    const r = stage3([['AB', { gaiaSourceId: '42' }, measured(), { gaiaSourceId: '43' }, measured()]]);
    const codes = calibrationRows(r, [
      gaia('42', { parallaxMas: 10, gMag: 6.5, ruwe: 1.0 }),
      gaia('43', { parallaxMas: 10, gMag: 15, ruwe: 2.0 }),
    ]).map(([key, code]) => [key, code]);
    expect(codes).toEqual([
      [`multiples:${W}-AB/A`, 'astrometry.calibration.zero-point.applied'],
      [`multiples:${W}-AB/A`, 'astrometry.calibration.inflation.not-applied.g-magnitude-out-of-range'],
      [`multiples:${W}-AB/B`, 'astrometry.calibration.zero-point.applied'],
      [`multiples:${W}-AB/B`, 'astrometry.calibration.inflation.applied.lower-limit'],
    ]);
  });

  it('takes a companion at exactly 5″ as outside the fit\'s "θ > 5 arcsec"', () => {
    const r = stage3([['AB', { gaiaSourceId: '42' }, measured(), {}, UNRESOLVED_ASTROMETRY]], undefined, W, EL_BADRY_FIT_MIN_SEPARATION_ARCSEC);
    expect(calibrationRows(r, [gaia('42', { parallaxMas: 10, gMag: 15, ruwe: 1.0 })]).map(([, code]) => code)).toEqual([
      'astrometry.calibration.zero-point.applied', 'astrometry.calibration.inflation.applied.lower-limit',
    ]);
  });

  it('writes nothing for a Gaia row with no parallax', () => {
    const r = stage3([['AB', { gaiaSourceId: '42' }, UNRESOLVED_ASTROMETRY, {}, UNRESOLVED_ASTROMETRY]]);
    expect(calibrationRows(r, [gaia('42', { gMag: 12 })])).toEqual([]);
  });
});

describe('astrometryCounts', () => {
  it('counts each route, both unresolved codes as one', () => {
    const r = stage3([
      ['AB', { gaiaSourceId: '42' }, measured(), {}, UNRESOLVED_ASTROMETRY],
      ['AC', { gaiaSourceId: '42' }, measured(), { hip: 9 }, UNRESOLVED_ASTROMETRY],
    ], 5);
    expect(astrometryCounts(astrometryLineageLines(r, NONE))).toEqual({
      astrometry_gaia_nss_systemic: 0, astrometry_hip2_long_baseline: 0, astrometry_gaia_5p: 2, astrometry_gaia_2p: 0,
      astrometry_tycho2: 0, astrometry_cns5: 0, astrometry_simbad: 0, astrometry_athyg_position: 0, astrometry_unresolved: 2,
      astrometry_parallax_gaia_dr3_inversion: 2, astrometry_parallax_hip2_parallax: 0, astrometry_parallax_gliese_plx: 0,
      astrometry_parallax_cns5_plx: 0, astrometry_parallax_simbad_plx: 0, astrometry_parallax_gliese_photometric_plx: 0,
      astrometry_parallax_athyg_distance: 0,
    });
  });
});

describe('ASTROMETRY_INVARIANTS', () => {
  it('fails a component that binds an identifier yet gets no astrometry, unless named', () => {
    const r = stage3([['AB', { hip: 9 }, UNRESOLVED_ASTROMETRY, { gaiaSourceId: '7' }, UNRESOLVED_ASTROMETRY]], undefined, '06451-1643');
    const [held] = invariantViolations(ASTROMETRY_INVARIANTS, sortLineageLines(astrometryLineageLines(r, NONE)));
    expect(held.rows.map((row) => row.key)).toEqual(['multiples:06451-1643-AB/A']);
    expect(held.stale).toHaveLength(2);
  });
});
