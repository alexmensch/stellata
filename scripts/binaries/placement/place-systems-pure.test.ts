import { describe, expect, it } from 'vitest';

import { componentKey } from '../component-tokens-pure';
import { allBut, system, WDS, type FixtureStar, type FixtureSystem } from './placement-fixture';
import { closerSides, placeSystems, primaryPlacement } from './place-systems-pure';
import { PRIMARY_PARALLAX_SN_MIN, REAL_DEPTH_RATIO_MAX, START_DISTANCE_RATIO_MAX, type SystemPlacement } from './placement-pure';

const place = (s: FixtureSystem, ...rejected: readonly string[]) => placeSystems(s.systems, allBut(...rejected));
const masOf = ({ components }: SystemPlacement, token: string): number | null => components.get(componentKey(WDS, token))?.parallax.parallaxMas ?? null;

describe('placeSystems: one distance', () => {
  it('puts every member at the inverse-variance mean of the agreeing parallaxes', () => {
    const p = place(system(['AB', 'AC'], { A: { mas: 100, error: 0.2 }, B: { mas: 100.3, error: 0.1 } }));
    for (const t of ['A', 'B', 'C']) expect(masOf(p, t)).toBeCloseTo((100 / 0.04 + 100.3 / 0.01) / (1 / 0.04 + 1 / 0.01), 9);
  });

  it('starts from the best undisturbed parallax, the primary\'s or not (HIP 19206)', () => {
    const p = place(system(['AB'], { A: { mas: 22.4, error: 0.41, disturbed: true }, B: { mas: 28.11, error: 0.02 } }));
    expect([masOf(p, 'A'), masOf(p, 'B')]).toEqual([28.11, 28.11]);
    expect(p.groups[0].outcome).toMatchObject({ kind: 'placed', refused: [{ component: 'A' }] });
  });

  it('starts only from a star within START_DISTANCE_RATIO_MAX of the primary\'s own distance (13490-4229)', () => {
    const at = (ratio: number, error = 1) => masOf(place(system(['AB'], { A: { mas: 33, error }, B: { mas: 33 / ratio, error: 0.02 } })), 'A');
    expect(at(START_DISTANCE_RATIO_MAX * 1.01)).toBe(33);
    expect(at(1 / (START_DISTANCE_RATIO_MAX * 1.01))).toBe(33);
    expect(at(START_DISTANCE_RATIO_MAX * 0.99)).toBe(33 / (START_DISTANCE_RATIO_MAX * 0.99));
    expect(at(10, 33 / PRIMARY_PARALLAX_SN_MIN)).toBe(33);
    expect(at(10, 33 / (PRIMARY_PARALLAX_SN_MIN * 0.99))).toBe(3.3);
  });

  it('still averages in a star past that ratio which the primary\'s error allows', () => {
    const p = place(system(['AB'], { A: { mas: 10, error: 1.8 }, B: { mas: 5, error: 0.02 } }));
    expect(masOf(p, 'A')).toBeCloseTo(5, 2);
    expect(p.groups[0].outcome).toMatchObject({ refused: [] });
  });

  it('holds no star to a primary\'s borrowed parallax', () => {
    expect(masOf(place(system(['AB'], { A: { mas: 33, borrowed: true }, B: { mas: 2, error: 0.02 } })), 'A')).toBe(2);
  });

  it('lets a disturbed fit that agrees outweigh a coarse one it joins (GJ 1245)', () => {
    const p = place(system(['AB'], { A: { mas: 212, error: 4.3 }, B: { mas: 214.5745, error: 0.0476, disturbed: true } }));
    expect(masOf(p, 'A')).toBeCloseTo(214.574, 3);
  });

  it('never lets a borrowed parallax outrank a star\'s own fit (06422+5038)', () => {
    const p = place(system(['AB'], { A: { mas: 1.7, error: 0.05, disturbed: true }, B: { mas: 11.7, error: 0.01, borrowed: true } }));
    expect(masOf(p, 'B')).toBe(1.7);
  });

  it('compares two Gaia parallaxes on their common calibration footing: γ¹ For AB, A too bright for the zero-point B takes', () => {
    const eclLatDeg = -38.73;
    const p = place(system(['AB'], {
      A: { mas: 8.9169, error: 0.0285, calibratedOn: { gMag: 5.859436, eclLatDeg } },
      B: { mas: 9.002, error: 0.017, calibratedOn: { gMag: 11.809315, eclLatDeg } },
    }));
    expect(p.groups[0].outcome).toMatchObject({ refused: [], from: [expect.anything(), expect.anything()] });
  });

  it('counts one measurement two components share once', () => {
    const p = place(system(['AB', 'AC'], { A: { mas: 100, error: 0.2 }, B: { mas: 100, error: 0.2, rowOf: 'A' }, C: { mas: 100.4, error: 0.2 } }));
    expect(masOf(p, 'A')).toBeCloseTo(100.2, 12);
    expect(p.groups[0].outcome).toMatchObject({ from: [expect.anything(), expect.anything()], parallax: { parallaxErrorMas: expect.closeTo(0.2 / Math.SQRT2, 12) } });
  });

  it('keeps a pair no row ties to the rest with the system, unless it measures a distance (61 Cyg S and T)', () => {
    const at = (stars: Readonly<Record<string, FixtureStar>>) => masOf(place(system(['AB', 'ST'], { A: { mas: 100 }, ...stars })), 'S');
    expect(at({})).toBe(100);
    expect(at({ S: { mas: 2 } })).toBe(2);
    expect(masOf(place(system(['AB', 'AS', 'ST'], { A: { mas: 100 } }), 'AS'), 'S')).toBeNull();
  });

  it('leaves a component its pair rejected at its own distance, and a companion of that one with it', () => {
    const p = place(system(['AB', 'AC', 'CD'], { A: { mas: 100 }, C: { mas: 2 } }), 'AC');
    expect(['A', 'B', 'C', 'D'].map((t) => masOf(p, t))).toEqual([100, 100, 2, 2]);
  });
});

describe('placeSystems: parallax to distance', () => {
  const pcOf = ({ components }: SystemPlacement, token: string) => components.get(componentKey(WDS, token))?.distPc ?? null;
  const measuredA = { A: { mas: 10, error: 1, posteriorPc: 90 } };

  it('draws a system resting on one Gaia parallax at that star\'s posterior, the parallax kept as measured', () => {
    const p = place(system(['AB'], measuredA));
    expect([pcOf(p, 'A'), pcOf(p, 'B'), masOf(p, 'B')]).toEqual([90, 90, 10]);
  });

  it('inverts the mean of several, whatever each one\'s posterior', () => {
    const p = place(system(['AB'], { ...measuredA, B: { mas: 10, error: 1, posteriorPc: 80 } }));
    expect(pcOf(p, 'A')).toBe(100);
  });

  it('reads the posterior of the star that placed it, not of one left out', () => {
    expect(pcOf(place(system(['AB'], { A: { mas: 10, error: 0.1, posteriorPc: 90 }, B: { mas: 8, error: 0.2, posteriorPc: 120 } })), 'B')).toBe(90);
  });

  it('puts a star its pair rejected, and the first round\'s systems, at their own star\'s', () => {
    const s = system(['AB', 'AC'], { ...measuredA, C: { mas: 2, posteriorPc: 450 } });
    expect(pcOf(place(s, 'AC'), 'C')).toBe(450);
    expect(pcOf(primaryPlacement(s.systems), 'C')).toBe(90);
  });
});

describe('placeSystems: a primary nothing measures', () => {
  const unmeasured = system(['AB', 'AC'], { C: { mas: 2 } });

  it('gives its system no distance; a member with its own keeps it (04295+2617)', () => {
    const p = place(unmeasured);
    expect(['A', 'B', 'C'].map((t) => masOf(p, t))).toEqual([null, null, 2]);
    expect(p.groups[0].outcome).toEqual({ kind: 'unplaced', reason: 'primary_unmeasured' });
    expect(p.components.has(componentKey(WDS, 'A'))).toBe(true);
    expect(p.systems.has(WDS)).toBe(false);
  });

  it('counts a proper motion as a measurement of it', () => {
    expect(masOf(place(system(['AB'], { A: { pmra: 50 }, B: { mas: 40 } })), 'A')).toBe(40);
  });

  it('says when nothing in the group measures a parallax', () => {
    expect(place(system(['AB'], {})).groups[0].outcome).toEqual({ kind: 'unplaced', reason: 'nothing_measured' });
  });
});

describe('placeSystems: real depth', () => {
  // 1 pc nearer or farther at 100 pc is 0.1 mas; `ratio` sizes the sky separation it is held against.
  const [near, far] = [10.0, 1000 / 101];
  const apartBy = (ratio: number): FixtureStar => ({ mas: far, error: 0.005, eastArcsec: ((1 / ratio) / 100) * 206264.806 });

  it('keeps a significant depth no more than REAL_DEPTH_RATIO_MAX times the sky separation (Proxima)', () => {
    const at = (ratio: number) => place(system(['AB'], { A: { mas: near, error: 0.004 }, B: apartBy(ratio) }));
    expect(masOf(at(REAL_DEPTH_RATIO_MAX * 0.99), 'B')).toBe(far);
    expect(masOf(at(REAL_DEPTH_RATIO_MAX * 1.01), 'B')).toBe(near);
    expect(at(REAL_DEPTH_RATIO_MAX * 0.99).groups.map((g) => [g.outcome.kind, g.components.join('')])).toEqual([['placed', 'A'], ['apart', 'B']]);
  });

  it('shares the distance among those that agree on it and those reached through them alone', () => {
    const p = place(system(['AB', 'AC', 'CD'], { A: { mas: near, error: 0.004 }, B: apartBy(1), C: { ...apartBy(1), mas: far + 0.001 } }));
    expect(masOf(p, 'B')).toBeCloseTo(far + 0.0005, 9);
    expect([masOf(p, 'C'), masOf(p, 'D')]).toEqual([masOf(p, 'B'), masOf(p, 'B')]);
    expect(p.groups.map((g) => [g.outcome.kind, g.components.join('')])).toEqual([['placed', 'A'], ['apart', 'BCD']]);
  });

  it('is no depth off a borrowed parallax (22375-6706 C)', () => {
    expect(masOf(place(system(['AB'], { A: { mas: near, error: 0.004 }, B: { ...apartBy(1), borrowed: true } })), 'B')).toBe(near);
  });

  it('is no depth where the gap is under 3σ of the system\'s distance', () => {
    expect(masOf(place(system(['AB'], { A: { mas: near, error: 0.05 }, B: { ...apartBy(1), error: 0.05 } })), 'B')).toBeCloseTo((near + far) / 2, 9);
  });
});

describe('placeSystems: motion', () => {
  const pmOf = (stars: Readonly<Record<string, FixtureStar>>) => place(system(['AB'], stars)).components.get(componentKey(WDS, 'A'))!.pm!.pmraMasyr;

  it('is the inverse-variance mean of the agreeing motions, orbital motion allowed for', () => {
    const wide = { mas: 100, eastArcsec: 5 };
    expect(pmOf({ A: { mas: 100, pmra: 1000, pmError: 1 }, B: { ...wide, pmra: 1010, pmError: 1 } })).toBeCloseTo(1005, 9);
  });

  it('leaves out a motion no orbit explains', () => {
    expect(pmOf({ A: { mas: 100, pmra: 1000, pmError: 1 }, B: { mas: 100, eastArcsec: 5, pmra: 9000, pmError: 1 } })).toBe(1000);
  });
});

describe('closerSides', () => {
  const s = system([['AD', 116], ['AC', 114], ['CD', 5]], { A: { mas: 12, error: 0.3 }, C: { mas: 1.9 } });
  const [ad, , cd] = s.pairs;
  const sides = (p: typeof ad, ...rejected: readonly string[]) => closerSides(s.systems.get(WDS)!, allBut(...rejected), p);

  it('lends a component the distance of the nearer star that claims it, and nothing from a wider pair (06171+0957 D)', () => {
    expect(sides(ad, 'AC').secondary?.parallax.parallaxMas).toBe(1.9);
    expect(sides(cd, 'AC').secondary).toBeNull();
  });

  it('lends the distance of a group whose primary nothing measures, which has none to be drawn at (19132-0327 BC)', () => {
    const t = system([['A,BC', 93], ['BC,D', 7]], { A: { mas: 3.35 }, D: { mas: 0.49 } });
    expect(closerSides(t.systems.get(WDS)!, allBut(), t.pairs[0]).secondary?.parallax.parallaxMas).toBe(0.49);
    expect(masOf(place(t, 'A,BC'), 'BC')).toBeNull();
  });
});

describe('primaryPlacement', () => {
  it('puts every component at the primary\'s own best parallax, and none where it has none', () => {
    const p = primaryPlacement(system(['AB', 'AC'], { A: { mas: 100 }, C: { mas: 2, error: 0.01 } }).systems);
    expect(['A', 'B', 'C'].map((t) => masOf(p, t))).toEqual([100, 100, 100]);
    expect(primaryPlacement(system(['AB'], { B: { mas: 2 } }).systems).components.size).toBe(0);
  });
});
