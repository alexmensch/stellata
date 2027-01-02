import { describe, expect, it } from 'vitest';
import { measuredA } from '../orbits/nss-elements-pure';
import { pairLabel } from '../build-log-pure';

import { componentKey } from '../component-tokens-pure';
import { gaia5pRow, mscOrbit } from '../load/load-fixture';
import { mscPairKey } from '../load/msc-pure';
import { ORBIT_VIA_ON_FILE, type MultiplesRecord, SPECT_VIA } from '../multiples-record-pure';
import { astrometryMap, indices, sourced, xid } from '../resolve/resolve-fixture';
import { stage6Counts } from './attach-multiples';
import { stage6Report } from './stage6-report-pure';
import { measured } from '../astrometry/astrometry-fixture';
import { UNRESOLVED_ASTROMETRY } from '../astrometry/routes-pure';
import { HIP_PHOTOMETRY } from '../../catalog/photometry/hip-photometry-source';
import { SIMBAD_SPTYPE } from '../../catalog/spectral/simbad-sptype-source';
import { emptySimbadSpectralIndex } from '../../catalog/spectral/spectral-resolve';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { elements, runStage6, type PairSpec } from './stage6-fixture';
import { orbitOn } from '../orbits/orbit-fixture';
import type { PairOrbit } from '../orbits/select-orbit-pure';

const UNRESOLVED_PAIR = [UNRESOLVED_ASTROMETRY, UNRESOLVED_ASTROMETRY] as const;
const sides = (p: string | null, s: string | null) => ({ primary: sourced(p), secondary: sourced(s) });
const row = (rows: readonly MultiplesRecord[], systemId: string, comp: string): MultiplesRecord =>
  rows.find((r) => r.systemId === systemId && r.comp === comp)!;

describe('attachStage6 — the pair walk', () => {
  it('drops a pair Stage 5 classified optical', () => {
    expect(runStage6([{ ...sides('1', '2'), optical: 'gaia_pair_rejected' }]).rows).toEqual([]);
  });

  it('emits two rows per physical pair, primary first', () => {
    const { rows } = runStage6([{
      primary: { gaiaSourceId: '1', resolveVia: 'orb6_hip' }, secondary: { gaiaSourceId: '2', resolveVia: 'manifest_hip' },
    }]);
    expect(rows.map((r) => [r.systemId, r.comp, r.orbitRole, r.resolveVia])).toEqual([
      ['WDS-1-AB', 'A', 'primary', 'orb6_hip'],
      ['WDS-1-AB', 'B', 'secondary', 'manifest_hip'],
    ]);
  });

  it('drops, and records, a pair with neither side placed', () => {
    const result = runStage6([{ ...sides('1', '2'), astrometry: UNRESOLVED_PAIR }]);
    expect([result.rows, result.droppedNoPosition.map(pairLabel)]).toEqual([[], ['WDS-1AB']]);
  });

  it('takes each side\'s HD from the manifest record bound to its own source (53 Aqr)', () => {
    const { rows } = runStage6([sides('1', '2')], indices({ manifestHds: { bySource: new Map([['1', 212698], ['2', 212697]]) } }));
    expect(rows.map((r) => r.hd)).toEqual([212698, 212697]);
  });

  it('places a pair with no parallax of its own at its system\'s distance (40 Eri BC)', () => {
    const W = '04153-0739';
    const { rows } = runStage6([
      { pair: { wdsId: W, components: 'AB' }, ...sides('1', '2'), astrometry: [measured({ raDeg: 0 }), UNRESOLVED_ASTROMETRY] },
      { pair: { wdsId: W, components: 'BC' }, ...sides('3', '4'), astrometry: UNRESOLVED_PAIR },
    ], indices({ simbadWdsSpectra: new Map([[componentKey(W, 'B'), 'DA2.9']]) }));
    expect(rows).toHaveLength(4);
    const bcB = row(rows, `${W}-BC`, 'B');
    expect([bcB.spect, bcB.spectVia, bcB.astrometryVia]).toEqual(['DA2.9', 'simbad', 'system_inherited']);
    expect(bcB.distPc).toBeCloseTo(100.0, 6);
    expect(row(rows, `${W}-AB`, 'B').astrometryVia).toBe('system_inherited');
    expect(row(rows, `${W}-AB`, 'A').astrometryVia).toBe('gaia_5p');
  });

  it('carries the legacy regime of each orbit route', () => {
    const regimes = ORBIT_VIA_ON_FILE.map((orbitVia) =>
      [orbitVia, runStage6([{ ...sides('1', '2'), orbit: orbitOn(orbitVia, elements()) }]).rows.map((r) => r.regime)]);
    expect(regimes).toEqual([['orb6', [2, 2]], ['gaia_nss', [2, 2]], ['orb6_spectroscopic', [3, 3]], ['msc', [3, 3]]]);
    expect(runStage6([sides('1', '2')]).rows.map((r) => r.regime)).toEqual([0, 0]);
  });

  it('names the Gaia solution of a Gaia orbit on both rows, and none on another route', () => {
    const solutions = (orbit: PairOrbit) => runStage6([{ ...sides('1', '2'), orbit }]).rows.map((r) => r.gaiaSolution);
    expect(solutions(orbitOn('gaia_nss', elements(), 'EclipsingBinary'))).toEqual(['EclipsingBinary', 'EclipsingBinary']);
    expect(solutions(orbitOn('orb6', elements()))).toEqual([null, null]);
  });

  it('names the catalogue that first listed the pair on both rows, whatever its orbit\'s, and none on a standalone row', () => {
    const msc = mscOrbit();
    const { rows } = runStage6(
      [{ pair: { origin: msc.origin }, ...sides('1', '2'), orbit: orbitOn('gaia_nss', elements()) }], indices(), new Map([[componentKey('WDS-1', 'D'), xid('WDS-1', 'D', null)]]),
    );
    expect(rows.map((r) => r.pairSource)).toEqual(['msc', 'msc', null]);
  });

  it('carries the pair\'s published ρ, θ, year and Δmag on both rows (Sirius)', () => {
    const { rows } = runStage6([{ pair: { rhoLast: 8.502, thetaLast: 174.5, dateLast: 2015, magPri: 1.46, magSec: 8.49 }, ...sides('1', '2') }]);
    for (const r of rows) {
      expect([r.sepArcsec, r.paDeg]).toEqual([8.502, 174.5]);
      expect(r.sepPaEpochJd).toBeCloseTo(2457023.75, 4);
      expect(r.dmag).toBeCloseTo(7.03, 4);
    }
  });

  it('leaves missing pair geometry empty', () => {
    const { rows } = runStage6([{ pair: { rhoLast: null, thetaLast: null, dateLast: null, magPri: null, magSec: null }, ...sides('1', '2') }]);
    for (const r of rows) expect([r.sepArcsec, r.paDeg, r.sepPaEpochJd, r.dmag]).toEqual([null, null, null, null]);
  });
});

describe('attachStage6 — photometry_via', () => {
  const lit = (sourceId: string) => gaia5pRow({ sourceId, parallaxMas: 10.0, gMag: 8.0, bpMag: 8.6, rpMag: 7.4 });

  it('reads each side\'s own Gaia row', () => {
    const { rows } = runStage6([sides('1', '2')], indices({ srcToAstrometry: astrometryMap([lit('1'), lit('2')]) }));
    expect(rows.map((r) => r.photometryVia)).toEqual(['gaia_riello', 'gaia_riello']);
  });

  it('falls back to the printed Hipparcos V, which on a shared HIP is the primary\'s light (Sirius)', () => {
    const shared = { gaiaSourceId: null, hip: 32349, resolveVia: 'unresolved' as const };
    const { rows } = runStage6([{ primary: shared, secondary: shared }], indices({ hipVMag: new Map([[32349, { value: -1.44, ref: sourceRowRef(HIP_PHOTOMETRY, 32349) }]]) }));
    expect(rows.map((r) => r.photometryVia)).toEqual(['printed_hip', 'system_inherited']);
  });

  it('tags a row nothing lights none', () => {
    expect(runStage6([sides('1', '2')]).rows.map((r) => [r.photometryVia, r.absmag, r.ci])).toEqual([['none', null, null], ['none', null, null]]);
  });

  it('reads the absolute magnitude at the distance the row is placed at', () => {
    const { rows } = runStage6([{ ...sides('1', '2'), astrometry: [measured({ parallaxMas: 100 }), UNRESOLVED_ASTROMETRY] }], indices({
      srcToAstrometry: astrometryMap([lit('1'), lit('2')]),
    }));
    expect([rows[1].astrometryVia, rows[1].distPc]).toEqual(['system_inherited', 10]);
    expect(rows[1].absmag).toBe(rows[0].absmag);
  });
});

describe('attachStage6 — q and the estimated elements', () => {
  const typed = (primarySpect: string, secondarySpect: string | null) => indices({
    simbadWdsSpectra: new Map([
      [componentKey('WDS-1', 'A'), primarySpect], ...(secondarySpect === null ? [] : [[componentKey('WDS-1', 'B'), secondarySpect] as const]),
    ]),
  });
  const at100 = { astrometry: [measured({ parallaxMas: 100 }), measured({ parallaxMas: 100 })] as const };
  const orb6Visual = elements({ pDays: 29133.07, e: 0.5, a: measuredA(23.0), iRad: 1.0, periastronRad: 0.2, nodeRad: 0.3 });
  const nss = elements({ pDays: 1.0, e: 0.1, a: measuredA(0.1), iRad: 1.0, periastronRad: 0.2, nodeRad: 0.3, q: 0.85 });

  const unlit = { pair: { magPri: null, magSec: null }, ...sides('1', '2'), ...at100 };

  it('fills a visual orbit\'s q from both spectral types (α Cen)', () => {
    const { rows } = runStage6([{ ...sides('1', '2'), ...at100, orbit: { orbitVia: 'orb6', elements: orb6Visual } }], typed('G2V', 'K1V'));
    for (const r of rows) {
      expect(r.q).toBeCloseTo(0.4318, 4);
      expect(r.qVia).toBe('spectral_types');
    }
  });

  it('reads the pair\'s magnitudes and never a type both sides share', () => {
    const orbit = { orbitVia: 'orb6' as const, elements: orb6Visual };
    const shared = indices({ spectral: { simbad: { ...emptySimbadSpectralIndex(), bySourceId: new Map([['1', {
      spType: 'G2V', spQual: null, otype: null, sourceId: '1', ref: sourceRowRef(SIMBAD_SPTYPE, 1),
    }]]) } } });
    const via = (over: PairSpec) => runStage6([{ ...unlit, ...sides('1', '1'), ...over, orbit }], shared).rows.map((r) => r.qVia);
    expect(via({ pair: { magPri: 4.4, magSec: 6.0 } })).toEqual(['magnitudes', 'magnitudes']);
    expect(via({})).toEqual(['none', 'none']);
  });

  it('reads the MSC\'s masses under the secondary\'s re-anchored token (Aa1,2)', () => {
    const { rows } = runStage6([{ ...unlit, pair: { ...unlit.pair, components: 'Aa1,2' }, orbit: { orbitVia: 'orb6', elements: orb6Visual } }], indices({
      msc: { massesBySystem: new Map([['WDS-1', { velocities: [], masses: [{ sides: ['Aa1', 'Aa2'], periodDays: orb6Visual.pDays, states: { priMsun: 3, secMsun: 1 } }] }]]) },
    }));
    expect(rows.map((r) => [r.q, r.qVia])).toEqual([[0.25, 'msc_masses'], [0.25, 'msc_masses']]);
  });

  it('keeps a q the orbit published, whatever the types would estimate', () => {
    const { rows } = runStage6([{ ...sides('1', '2'), ...at100, orbit: orbitOn('gaia_nss', nss) }], typed('F0V', 'A5V'));
    expect(rows.map((r) => r.q)).toEqual([0.85, 0.85]);
  });

  it('leaves a visual orbit\'s q empty when nothing gives it', () => {
    const { rows } = runStage6([{ ...unlit, orbit: { orbitVia: 'orb6', elements: orb6Visual } }], typed('G2V', null));
    expect(rows.map((r) => r.q)).toEqual([null, null]);
  });

  it('defaults an NSS orbit\'s q when nothing gives it, and estimates its a', () => {
    const orbit = orbitOn('gaia_nss', elements({ pDays: 12.5, periastronRad: 0.2 }));
    const { rows } = runStage6([{ ...unlit, orbit }], typed('G2V', null));
    expect(rows.map((r) => r.q)).toEqual([1 / 3, 1 / 3]);
    expect(rows[0].aVia).toBe('kepler_mass_estimate');
  });

  it('fills no q without an orbit', () => {
    expect(runStage6([{ ...sides('1', '2'), ...at100 }], typed('G2V', 'K0V')).rows.map((r) => r.q)).toEqual([null, null]);
  });
});

describe('attachStage6 — MSC magnitudes', () => {
  const msc = indices({ msc: { pairMags: new Map([[mscPairKey('WDS-1', 'Aa', 'Ab'), { vmagPri: 5.02, vmagSec: 7.42 }]]) } });

  it('fills a pair\'s magnitudes from the MSC when WDS prints none, and records it', () => {
    const result = runStage6([{ pair: { components: 'Aa,Ab', magPri: null, magSec: null }, ...sides('1', '1'), optical: 'fitting_orbit_kept' }], msc);
    for (const r of result.rows) {
      expect([r.magPri, r.magSec]).toEqual([5.02, 7.42]);
      expect(r.dmag).toBeCloseTo(2.4, 7);
    }
    expect(result.mscMagFills).toEqual(['WDS-1Aa,Ab']);
  });

  it('never overwrites the WDS magnitudes', () => {
    const { rows } = runStage6([{ pair: { components: 'Aa,Ab', magPri: 4.0, magSec: 6.0 }, ...sides('1', '1'), optical: 'fitting_orbit_kept' }], msc);
    expect([rows[0].magPri, rows[0].magSec]).toEqual([4.0, 6.0]);
  });
});

describe('attachStage6 — standalone components', () => {
  const W = '11111+1111';
  const xids = new Map([
    [componentKey(W, 'A'), xid(W, 'A', '1')],
    [componentKey(W, 'B'), xid(W, 'B', '2')],
    [componentKey(W, 'C'), { ...xid(W, 'C', '3', 42), simbadMainId: '* C' }],
  ]);

  it('emits a SIMBAD-known component no pair reached, at its system\'s distance', () => {
    const { rows } = runStage6(
      [{ pair: { wdsId: W }, ...sides('1', '2'), astrometry: [measured({ raDeg: 0 }), measured({ raDeg: 0 })] }],
      indices({ simbadWdsSpectra: new Map([[componentKey(W, 'C'), 'M5V']]) }),
      xids,
    );
    expect(rows).toHaveLength(3);
    const c = row(rows, `${W}-_C`, 'C');
    expect([c.orbitRole, c.spect, c.spectVia, c.regime, c.hip, c.gaiaSourceId, c.astrometryVia, c.photometryVia]).toEqual([
      'standalone', 'M5V', 'simbad', 0, 42, '3', 'system_inherited', 'none',
    ]);
    expect(c.distPc).toBeCloseTo(100.0, 6);
    expect([c.sepArcsec, c.paDeg, c.sepPaEpochJd, c.dmag]).toEqual([null, null, null, null]);
  });

  it('skips a component the pair walk emitted', () => {
    const { rows } = runStage6([{ pair: { wdsId: W }, ...sides('1', '2') }], indices(), new Map([...xids].slice(0, 2)));
    expect(rows.map((r) => r.orbitRole)).toEqual(['primary', 'secondary']);
  });

  it('emits a position-less row when neither Gaia nor the system places it', () => {
    const { rows } = runStage6([], indices(), new Map([[componentKey('99999+9999', 'X'), xid('99999+9999', 'X', null)]]));
    expect(rows.map((r) => [r.systemId, r.distPc, r.astrometryVia])).toEqual([['99999+9999-_X', null, 'unresolved']]);
  });
});

describe('stage6Counts and stage6Report', () => {
  const result = runStage6([
    { ...sides('1', '2'), orbit: orbitOn('gaia_nss', elements()) },
    { pair: { components: 'AC' }, ...sides('1', '3'), optical: 'gaia_pair_rejected' },
    { pair: { wdsId: 'WDS-2' }, ...sides('4', '5'), astrometry: UNRESOLVED_PAIR },
  ], indices(), new Map([[componentKey('WDS-1', 'D'), xid('WDS-1', 'D', null)]]));

  it('counts what the snapshot pins, every closed set zero-filled', () => {
    const counts = stage6Counts(result);
    expect(counts).toMatchObject({
      multiples_rows_emitted: 3, multiples_standalone_emitted: 1,
      multiples_astrometry_system_inherited: 1, multiples_orbit_q_populated: 2, multiples_sep_arcsec_populated: 2,
      pair_source_wds: 1, pair_source_orb6: 0, pair_source_msc: 0, pair_source_gaia_nss: 0,
      a_via_kepler_mass_estimate: 2, a_via_none: 1, a_via_catalog: 0, spect_none: 3, msc_pair_mags_filled: 0,
    });
  });

  it('logs the fill, the dropped sample, the row split and the spect provenance', () => {
    expect(stage6Report(result)).toEqual([
      'filled pair mags from MSC pair-side V magnitudes on 0 pairs',
      'position-less pair drops: kept pairs with neither side placed never reach multiples.tsv: 1 pairs (sample: WDS-2AB)',
      'multiples.tsv: 3 component rows (1 physical pairs + 1 standalone rows)',
      `spect provenance: ${SPECT_VIA.map((v) => `${v}=${v === 'none' ? 3 : 0}`).join(', ')}`,
    ]);
  });
});
