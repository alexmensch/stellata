// @reads-build

// The shipped record drawn by the viewer's own clock peaks when the star was observed to.

import { existsSync } from 'node:fs';
import { Vector4 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';

import { loadCatalog, type Catalog } from '../../scripts/catalog/catalog-lookup';
import { publicFile } from '../../scripts/util/paths';
import { J2000_JD, SECONDS_PER_DAY } from '../../src/astro-core/astronomy-constants';
import { CATALOG_MANIFEST_FILENAME, NO_PHASE, isPairVariable } from '../../src/catalog-format/record/catalog-pure';
import { packPulsation, pulsationPhase, setPulsationClock } from '../../src/client/star-pipeline/pulsation/pulsation-phase-pure';

describe.skipIf(!existsSync(publicFile(CATALOG_MANIFEST_FILENAME)))('pulsation anchors, as shipped', () => {
  let catalog: Catalog;
  beforeAll(async () => { catalog = await loadCatalog(); });

  function byHip(hip: number) {
    for (const r of catalog.records()) if (r.hip === hip) return r;
    throw new Error(`no record for HIP ${hip}`);
  }

  /** Cycles between `jd` and the nearest maximum the viewer draws. */
  function cyclesOffMaximum(hip: number, jd: number): number {
    const r = byHip(hip);
    const clock = setPulsationClock(new Vector4(), jd - J2000_JD, 1 / SECONDS_PER_DAY);
    const phase = pulsationPhase(clock, r.periodDays, packPulsation(r.varType, r.phaseAtJ2000 ?? NO_PHASE));
    return Math.min(phase, 1 - phase);
  }

  // BJD of the G-band maximum, Gaia DR3 vari_cepheid / vari_rrlyrae epoch_g + 2455197.5.
  it.each([
    ['del Cep', 110991, 2_456_880.648056],
    ['RR Lyr', 95497, 2_456_962.729463],
  ])('%s is at maximum light at the time Gaia observed one', (_, hip, jd) => {
    expect(cyclesOffMaximum(hip, jd)).toBeLessThan(1e-5);
  });

  it('del Cep peaks 0.03 cycle from GCVS\'s own epoch, which did not anchor it', () => {
    expect(cyclesOffMaximum(110991, 2_455_479.905)).toBeCloseTo(0.03, 2);
  });

  it('no pair variable carries a phase', () => {
    for (const r of catalog.records()) if (isPairVariable(r.varType)) expect(r.phaseAtJ2000).toBeNull();
  });
});
