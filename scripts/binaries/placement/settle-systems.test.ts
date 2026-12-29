import { describe, expect, it } from 'vitest';

import { componentKey } from '../component-tokens-pure';
import { system, WDS, type FixtureStar, type FixtureSystem } from './placement-fixture';
import { MAX_ROUNDS, settle, type Round } from './settle-systems';

/** Settles `s` with a judge that names, for each round, the `components` fields it keeps. */
function run(s: FixtureSystem, keep: (round: Round, n: number) => readonly string[]) {
  const seen: Round[] = [];
  const settled = settle(s.systems, (round, pairs) => {
    seen.push(round);
    const names = keep(round, seen.length);
    return new Map(pairs.map((p) => [p, names.includes(p.pair.components)]));
  }, (kept) => kept);
  return { settled, seen };
}

const masOf = ({ placement }: Round, token: string) => placement.components.get(componentKey(WDS, token))?.parallax.parallaxMas ?? null;

const STARS: Readonly<Record<string, FixtureStar>> = { A: { mas: 100 }, C: { mas: 2 } };

describe('settle', () => {
  it('starts at the primary\'s distance and ends on verdicts made at the placement it returns', () => {
    const s = system(['AB', 'CD', 'AC'], STARS);
    const { settled, seen } = run(s, () => ['AB', 'CD']);
    expect([settled.rounds, masOf(seen[0], 'D'), masOf(settled, 'D')]).toEqual([2, 100, 2]);
    expect(settled.placement).toBe(seen[1].placement);
  });

  it('asks again while a verdict that depends on the last round\'s distances still moves', () => {
    const s = system(['AB', 'CD', 'AC'], STARS);
    const { settled } = run(s, (round) => (masOf(round, 'D') === 100 ? ['AB'] : ['AB', 'CD']));
    expect([settled.rounds, masOf(settled, 'D')]).toEqual([3, 2]);
  });

  it('is not settled by a placement that stood still while a verdict flipped', () => {
    const s = system(['AB', 'BC', 'AC'], { A: { mas: 100 } });
    const { settled, seen } = run(s, (_, n) => (n === 1 ? ['AB', 'BC', 'AC'] : ['AB', 'BC']));
    expect(masOf(seen[1], 'C')).toBe(masOf(seen[2], 'C'));
    expect([settled.rounds, [...settled.verdicts.values()].filter((kept) => kept).length]).toEqual([3, 2]);
  });

  it('asks again only of the systems whose verdicts moved, and returns the others\' as they stood', () => {
    const [moving, still] = [system(['AB', 'CD', 'AC'], STARS), system(['AB', 'BC'], STARS, 'PX-2')];
    const asked: (readonly string[])[] = [];
    const settled = settle(new Map([...moving.systems, ...still.systems]), (round, pairs) => {
      asked.push([...new Set(pairs.map((p) => p.pair.wdsId))]);
      const names = masOf(round, 'D') === 100 ? ['AB', 'BC'] : ['AB', 'BC', 'CD'];
      return new Map(pairs.map((p) => [p, { kept: names.includes(p.pair.components), round: asked.length }]));
    }, ({ kept }) => kept);
    expect(asked).toEqual([[WDS, 'PX-2'], [WDS, 'PX-2'], [WDS]]);
    expect([...settled.verdicts].map(([p, v]) => [p.pair.wdsId, p.pair.components, v.round])).toEqual([
      [WDS, 'AB', 3], [WDS, 'CD', 3], [WDS, 'AC', 3], ['PX-2', 'AB', 2], ['PX-2', 'BC', 2],
    ]);
  });

  it('stops the build naming the pairs that never settle', () => {
    const s = system(['AB', 'AC'], STARS);
    expect(() => run(s, (_, n) => (n % 2 === 0 ? ['AB'] : ['AB', 'AC']))).toThrow(
      `system placement did not settle in ${MAX_ROUNDS} rounds, still flipping ${WDS}AC`,
    );
  });
});
