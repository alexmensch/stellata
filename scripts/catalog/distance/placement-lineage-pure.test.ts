import { describe, expect, it } from 'vitest';

import { SOL_ABSOLUTE_V_MAGNITUDE } from '../../../src/catalog-format/record/catalog-pure';
import { sourceRowRef, sourceRowRefText, type AnySourceRowRef } from '../../util/sources/row-ref-pure';
import { MAGNITUDE_PULL } from '../membership/magnitude-term/magnitude-pull-source';
import { GAIA_ASTROMETRY } from '../sources/gaia-astrometry-source';
import { HIP2 } from '../sources/hip2-source';
import { BAILER_JONES } from './refinement/bailer-jones-source';
import type { PosteriorBasis } from './refinement/distance-overrides-pure';
import { SIMBAD_VALUES } from '../simbad/simbad-values-source';
import { encodeLineageLine, stageLineageLine } from '../lineage/lineage-row-pure';
import { movingAt } from '../measured-position/measured-position-fixture';
import type { Tycho2SolutionKind } from '../measured-position/source-positions-pure';
import type { DirectionSolution } from './direction-cascade';
import type { BailerJonesStep } from './refinement/distance-overrides-pure';
import type { ParkedLedgerEntry } from './parallax/parked-ledger-pure';
import { invariantCheck, invariantViolations } from '../lineage/invariants/lineage-invariant-pure';
import {
  PLACEMENT_CODES, PLACEMENT_INVARIANTS, distViaBeforeLmc, parkedLedgerView, placementLineageLines,
  placementLineageRows, radialVelocityApplied, shippedDistVia, shippedVelocityVia,
  type Placement, type PlacedPlacement,
} from './placement-lineage-pure';

const SOURCE = '2000000000000000001';
const GAIA = sourceRowRef(GAIA_ASTROMETRY, SOURCE);
const HIP = sourceRowRef(HIP2, 37);
const SIMBAD = sourceRowRef(SIMBAD_VALUES, 9);
const BJ = sourceRowRef(BAILER_JONES, SOURCE);
const SOLUTION: DirectionSolution = {
  position: movingAt(0, 0, 2016, [1, 1]), velVia: 'gaia_pm',
};

const codes = (p: Placement): string[] => placementLineageRows(p).map((r) => `${r.role} ${r.code}`);

describe('placementLineageRows', () => {
  it('pins one star\'s placement chain, its refused tiers included', () => {
    const p: Placement = {
      kind: 'placed',
      key: 'i259:12',
      parallax: { via: 'gaia_dr3_inversion', value: { mas: 2, errMas: 0.1 }, evidence: [GAIA], refusals: [] },
      direction: {
        via: 'hip2_pm_discrepant',
        value: { ...SOLUTION, velVia: 'hip2_pm' },
        evidence: [HIP],
        refusals: [{ tier: 'gaia_5p', reason: 'pm_disagrees_with_hip2', ref: GAIA }],
      },
      pmRescue: null,
      published: null,
      bailerJones: { kind: 'override', ref: BJ, basis: 'preferred' },
      lmc: 'outside_cone',
      rv: {
        kind: 'kept',
        rv: {
          via: 'simbad',
          value: { kmS: 12, bibcode: '1953GCRV..C......0W', ref: SIMBAD },
          evidence: [SIMBAD],
          refusals: [],
        },
      },
      speed: 'bound',
    };
    expect(placementLineageRows(p)).toEqual([
      {
        stage: 'placement', key: 'i259:12', role: 'outcome', code: 'placement.parallax.gaia-dr3-inversion',
        params: '', evidence: [`gaia-dr3-astrometry:${SOURCE}`],
      },
      {
        stage: 'placement', key: 'i259:12', role: 'refused', code: 'placement.direction.refused.pm-disagrees-with-hip2',
        params: '{"tier":"gaia_5p"}', evidence: [`gaia-dr3-astrometry:${SOURCE}`],
      },
      {
        stage: 'placement', key: 'i259:12', role: 'outcome', code: 'placement.direction.hip2-pm-discrepant',
        params: '', evidence: ['i311:37'],
      },
      {
        stage: 'placement', key: 'i259:12', role: 'outcome', code: 'placement.distance.bailer-jones',
        params: '', evidence: [`i352:${SOURCE}`],
      },
      {
        stage: 'placement', key: 'i259:12', role: 'outcome', code: 'placement.rv.simbad.literature',
        params: '', evidence: ['simbad:9'],
      },
    ]);
  });

  it('cites no row that is the record\'s own origin', () => {
    const key = `gaia-dr3:${SOURCE}`;
    const own = sourceRowRef(MAGNITUDE_PULL, SOURCE);
    const [row] = placementLineageRows({
      kind: 'parked-no-v',
      key,
      ids: { tyc: null, hip: null, hd: null, gl: null, gaiaSourceId: SOURCE },
      parallax: { via: 'gaia_dr3_inversion', value: { mas: 2, errMas: 0.1 }, evidence: [own], refusals: [] },
    });
    expect(row.evidence).toEqual([]);
  });

  it('codes the position-only Gaia route apart from the five-parameter one', () => {
    const placed = (via: 'gaia_5p' | 'gaia_2p'): Placement => ({
      kind: 'placed',
      key: 'i259:1',
      parallax: { via: 'pair_member_parallax', value: { mas: 2, errMas: 0.1 }, evidence: [GAIA], refusals: [] },
      direction: { via, value: SOLUTION, evidence: [GAIA], refusals: [] },
      pmRescue: { via: 'none', refusals: [] },
      published: null,
      bailerJones: { kind: 'not-applied' },
      lmc: 'outside_cone',
      rv: { kind: 'kept', rv: { via: 'none', refusals: [] } },
      speed: 'bound',
    });
    expect(codes(placed('gaia_2p'))).toContain('outcome placement.direction.gaia-2p');
    expect(codes(placed('gaia_5p'))).toContain('outcome placement.direction.gaia-5p');
    expect(codes(placed('gaia_2p'))).toContain('outcome placement.pm-rescue.none.unreached');
  });

  it('codes the Tycho-2 solution, the rescue outcome, the rv band or citation, and the speed band', () => {
    const base: PlacedPlacement = {
      kind: 'placed',
      key: 'i259:1',
      parallax: { via: 'pair_member_parallax', value: { mas: 2, errMas: 0.1 }, evidence: [GAIA], refusals: [] },
      direction: { via: 'gaia_5p', value: SOLUTION, evidence: [GAIA], refusals: [] },
      pmRescue: null,
      published: null,
      bailerJones: { kind: 'not-applied' },
      lmc: 'outside_cone',
      rv: { kind: 'kept', rv: { via: 'none', refusals: [] } },
      speed: 'bound',
    };
    const tycho2 = (tycho2Solution: Tycho2SolutionKind): PlacedPlacement => (
      { ...base, direction: { via: 'tycho2', value: { ...SOLUTION, tycho2Solution }, evidence: [], refusals: [] } }
    );
    expect(codes(tycho2('mean'))).toContain('outcome placement.direction.tycho2.mean');
    expect(codes(tycho2('photocentre'))).toContain('outcome placement.direction.tycho2.photocentre');
    expect(codes(tycho2('observed'))).toContain('outcome placement.direction.tycho2.observed');

    const refusedPm = { tier: 'simbad', reason: 'gaia_release', ref: SIMBAD } as const;
    expect(codes({ ...base, pmRescue: { via: 'none', refusals: [refusedPm] } }))
      .toContain('outcome placement.pm-rescue.none.gaia-release-refused');

    const gaiaRv = (errorKmS: number): PlacedPlacement => (
      { ...base, rv: { kind: 'kept', rv: { via: 'gaia_dr3', value: { kmS: 1, errorKmS }, evidence: [GAIA], refusals: [] } } }
    );
    expect(codes(gaiaRv(1))).toContain('outcome placement.rv.gaia-dr3.error-le1');
    expect(codes(gaiaRv(20.01))).toContain('outcome placement.rv.gaia-dr3.error-gt20');
    const simbadRv: PlacedPlacement = {
      ...base,
      rv: { kind: 'kept', rv: { via: 'simbad', value: { kmS: 1, bibcode: '2022yCat.1355....0G', ref: SIMBAD }, evidence: [SIMBAD], refusals: [] } },
    };
    expect(codes(simbadRv)).toContain('outcome placement.rv.simbad.gaia-release');

    expect(codes(base).filter((c) => c.includes('.velocity.'))).toEqual([]);
    expect(codes({ ...base, speed: 'above_escape' })).toContain('outcome placement.velocity.above-escape');
    expect(codes({ ...base, speed: 'clamped' })).toContain('outcome placement.velocity.clamped');
  });

  it('writes the LMC step for every in-cone row and none outside the cone', () => {
    const placed = (lmc: Extract<Placement, { kind: 'placed' }>['lmc']): Placement => ({
      kind: 'placed',
      key: 'i259:1',
      parallax: { via: 'pair_member_parallax', value: { mas: 2, errMas: 0.1 }, evidence: [GAIA], refusals: [] },
      direction: { via: 'gaia_5p', value: SOLUTION, evidence: [GAIA], refusals: [] },
      pmRescue: null,
      published: null,
      bailerJones: { kind: 'not-applied' },
      lmc,
      rv: { kind: 'kept', rv: { via: 'none', refusals: [] } },
      speed: 'bound',
    });
    const lmcCodes = (lmc: Parameters<typeof placed>[0]): string[] =>
      codes(placed(lmc)).filter((c) => c.includes('.lmc-'));
    expect(lmcCodes('outside_cone')).toEqual([]);
    expect(lmcCodes('snap')).toEqual(['outcome placement.distance.lmc-kinematic']);
    expect(lmcCodes('parallax_rules_out')).toEqual(['refused placement.distance.lmc-refused-by-own-parallax']);
    expect(lmcCodes('pm_outside_gate')).toEqual(['refused placement.distance.lmc-refused-pm-outside-gate']);
    expect(lmcCodes('no_pm')).toEqual(['refused placement.distance.lmc-refused-no-pm']);
  });

  it('writes a rejected radial term as its own outcome, and the steps that only fire when they do', () => {
    const p: Placement = {
      kind: 'placed',
      key: 'i259:2',
      parallax: { via: 'curated', value: { absoluteVMagnitude: SOL_ABSOLUTE_V_MAGNITUDE }, evidence: [], refusals: [] },
      direction: { via: 'curated', value: SOLUTION, evidence: [], refusals: [] },
      pmRescue: null,
      published: null,
      bailerJones: { kind: 'absent' },
      lmc: 'parallax_rules_out',
      rv: {
        kind: 'rejected',
        rv: { via: 'simbad', value: { kmS: 6824.7, bibcode: 'x', ref: SIMBAD }, evidence: [SIMBAD], refusals: [] },
      },
      speed: 'clamped',
    };
    expect(codes(p)).toEqual([
      'outcome placement.parallax.curated',
      'outcome placement.direction.curated',
      'outcome placement.distance.bailer-jones-absent',
      'refused placement.distance.lmc-refused-by-own-parallax',
      'outcome placement.rv.rejected-above-ceiling',
      'outcome placement.velocity.clamped',
    ]);
  });

  it('writes a parked record\'s steps up to the park, then the park', () => {
    expect(codes({
      kind: 'parked-no-position',
      key: 'i259:3',
      ids: { tyc: null, hip: 88759, hd: null, gl: null, gaiaSourceId: null },
      parallax: { via: 'pair_member_parallax', value: { mas: 2, errMas: 0.1 }, evidence: [GAIA], refusals: [] },
      direction: { via: 'none', refusals: [] },
    })).toEqual([
      'outcome placement.parallax.pair-member-parallax',
      'outcome placement.park.no-position',
    ]);
    expect(codes({
      kind: 'parked-parallax',
      key: 'i259:4',
      ids: { tyc: null, hip: 37, hd: null, gl: null, gaiaSourceId: null },
      parallax: {
        via: 'none',
        refusals: [{ tier: 'hip2_parallax', reason: 'below_sn_floor', mas: 2.62, ref: HIP }],
      },
    })).toEqual([
      'refused placement.parallax.refused.below-sn-floor',
      'outcome placement.park.refused-no-defensible-parallax',
    ]);
  });

  it('declares every park code with the park effect', () => {
    for (const [branch, d] of Object.entries(PLACEMENT_CODES.declarations)) {
      expect(d.effect, branch).toBe(branch.startsWith('park.') ? 'park' : 'none');
    }
  });
});

describe('parkedLedgerView', () => {
  it('reads back exactly the ledger entries the park rows were written from', () => {
    const entries: ParkedLedgerEntry[] = [
      { tyc: '1-2-1', hip: 7, hd: 55, gl: 'Gl 1', gaiaSourceId: SOURCE, reason: 'no_v_magnitude' },
      { tyc: null, hip: null, hd: null, gl: null, gaiaSourceId: SOURCE, reason: 'no_parallax_published' },
    ];
    const placements = entries.map(({ reason, ...ids }, i): Placement => ({
      kind: reason === 'no_v_magnitude' ? 'parked-no-v' : 'parked-parallax',
      key: `i259:${i}`,
      ids,
      parallax: reason === 'no_v_magnitude'
        ? { via: 'gaia_dr3_inversion', value: { mas: 2, errMas: 0.1 }, evidence: [GAIA], refusals: [] }
        : { via: 'none', refusals: [] },
    }));
    const lines = placements.flatMap(placementLineageLines);
    expect(lines).toEqual(placements.flatMap(placementLineageRows).map(encodeLineageLine));
    expect(parkedLedgerView(lines)).toEqual(entries);
  });

  it('refuses a malformed identifier cell rather than reading it as a number', () => {
    const [row] = placementLineageRows({
      kind: 'parked-no-v',
      key: 'i259:1',
      ids: { tyc: null, hip: 7, hd: null, gl: null, gaiaSourceId: null },
      parallax: { via: 'gaia_dr3_inversion', value: { mas: 2, errMas: 0.1 }, evidence: [GAIA], refusals: [] },
    }).filter((r) => r.code === 'placement.park.no-v-magnitude');
    expect(() => parkedLedgerView([stageLineageLine(PLACEMENT_CODES, { ...row, params: row.params.replace('"7"', '"7x"') })]))
      .toThrow('"7x" is not an integer');
  });
});

describe('PLACEMENT_INVARIANTS', () => {
  const placed = (key: string, bailerJones: BailerJonesStep, published: AnySourceRowRef | null = null): Placement => ({
    kind: 'placed',
    key,
    parallax: { via: 'gaia_dr3_inversion', value: { mas: 2, errMas: 0.1 }, evidence: [GAIA], refusals: [] },
    direction: { via: 'gaia_5p', value: SOLUTION, evidence: [GAIA], refusals: [] },
    pmRescue: null,
    published,
    bailerJones,
    lmc: 'outside_cone',
    rv: { kind: 'kept', rv: { via: 'none', refusals: [] } },
    speed: 'bound',
  });

  it('names the record whose Bailer-Jones posterior the pull lacks, and passes one it covers', () => {
    const lines = [
      ...placementLineageLines(placed('i259:4', { kind: 'override', ref: BJ, basis: 'preferred' })),
      ...placementLineageLines(placed('i259:5', { kind: 'absent' })),
    ];
    const [bj] = invariantViolations(PLACEMENT_INVARIANTS, lines);
    expect(bj.rows.map((r) => r.key)).toEqual(['i259:5']);
    const check = invariantCheck(bj);
    expect(check.kind).toBe('fail');
    expect(check.kind === 'fail' && check.message).toContain('i259:5\tplacement.distance.bailer-jones-absent');
  });

  it('codes a dust-dimmed star\'s geometric posterior and a published distance apart', () => {
    const distanceRows = (basis: PosteriorBasis, published: AnySourceRowRef | null = null) => placementLineageRows(placed('i259:4', { kind: 'override', ref: BJ, basis }, published))
      .filter((r) => r.code.startsWith('placement.distance.')).map((r) => [r.code, r.evidence]);
    expect(distanceRows('geometric')).toEqual([['placement.distance.bailer-jones-geometric', [`i352:${SOURCE}`]]]);
    expect(distanceRows('geometric', SIMBAD)).toEqual([['placement.distance.published', [sourceRowRefText(SIMBAD)]]]);
    expect(distanceRows('preferred')).toEqual([['placement.distance.bailer-jones', [`i352:${SOURCE}`]]]);
  });
});

describe('the shipped tiers read off a placed row', () => {
  const placed: PlacedPlacement = {
    kind: 'placed',
    key: 'i259:5',
    parallax: { via: 'gaia_dr3_inversion', value: { mas: 2, errMas: 0.1 }, evidence: [GAIA], refusals: [] },
    direction: { via: 'gaia_2p', value: { ...SOLUTION, velVia: 'zero' }, evidence: [GAIA], refusals: [] },
    pmRescue: { via: 'tycho2', value: movingAt(0, 0, 2016, [1, 1]).motion, evidence: [], refusals: [] },
    published: null,
    bailerJones: { kind: 'override', ref: BJ, basis: 'preferred' },
    lmc: 'outside_cone',
    rv: {
      kind: 'kept',
      rv: { via: 'simbad', value: { kmS: 12, bibcode: 'x', ref: SIMBAD }, evidence: [SIMBAD], refusals: [] },
    },
    speed: 'bound',
  };

  it('takes the distance from the last layer that moved it', () => {
    expect(distViaBeforeLmc(placed)).toBe('bailer_jones');
    expect(shippedDistVia(placed)).toBe('bailer_jones');
    expect(shippedDistVia({ ...placed, lmc: 'snap' })).toBe('lmc_kinematic');
    expect(shippedDistVia({ ...placed, published: SIMBAD, lmc: 'snap' })).toBe('published');
    expect(distViaBeforeLmc({ ...placed, lmc: 'snap' })).toBe('bailer_jones');
    expect(shippedDistVia({ ...placed, bailerJones: { kind: 'absent' } })).toBe('gaia_dr3_inversion');
  });

  it('credits the rescue for the motion, and nothing once the velocity is zeroed', () => {
    expect(shippedVelocityVia(placed)).toBe('tycho2_pm');
    expect(shippedVelocityVia({ ...placed, pmRescue: null, direction: { via: 'gaia_2p', value: SOLUTION, evidence: [GAIA], refusals: [] } }))
      .toBe('gaia_pm');
    expect(shippedVelocityVia({ ...placed, speed: 'clamped' })).toBe('zero');
    expect(radialVelocityApplied(placed)).toBe(true);
    expect(radialVelocityApplied({ ...placed, speed: 'clamped' })).toBe(false);
    expect(radialVelocityApplied({ ...placed, rv: { kind: 'kept', rv: { via: 'none', refusals: [] } } })).toBe(false);
  });
});
