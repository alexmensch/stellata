import { describe, expect, it } from 'vitest';
import { makeStar } from '../../parse/star-fixture';
import { lendSystemMotion } from './system-motion';

const still = (over: Parameters<typeof makeStar>[0]) => makeStar({ motionMeasured: false, ...over });
const lend = (stars: ReturnType<typeof makeStar>[], systems = stars.map(() => 'root 20')) => (
  lendSystemMotion(stars.map((_, idx) => ({ system: systems[idx], idx })), (i) => stars[i])
);

describe('lendSystemMotion', () => {
  it('gives a still member the whole velocity of the nearest one that moves', () => {
    const far = makeStar({ x: 20, y: 0.01, vx: 9, originKey: 'spine:1' });
    const near = makeStar({ x: 20, y: 0.001, vx: 1, vy: 2, vz: 3, originKey: 'spine:2' });
    const star = still({ x: 20, vx: 5, originKey: 'spine:3' });
    expect(lend([far, near, star])).toEqual([{ kind: 'lent', star, from: near }]);
    expect([star.vx, star.vy, star.vz, star.motionMeasured]).toEqual([1, 2, 3, true]);
  });

  it('never lends a lent motion on, and breaks a tie on the origin key, whatever the row order', () => {
    const a = makeStar({ x: 20, vx: 1, originKey: 'spine:1' });
    const b = makeStar({ x: 20, vx: 2, originKey: 'spine:2' });
    const stars = [still({ x: 20 }), b, a, still({ x: 20 })];
    expect(lend(stars).map((o) => (o.kind === 'lent' ? o.from : null))).toEqual([a, a]);
  });

  it('leaves a member still where its system has no motion, or none within the tidal limit', () => {
    const alone = still({ x: 20 });
    const apart = still({ x: 30 });
    const mover = makeStar({ x: 32, vx: 1 });
    expect(lend([alone, apart, mover], ['one', 'two', 'two'])).toEqual([
      { kind: 'none-moves', star: alone }, { kind: 'beyond-tidal-limit', star: apart, nearest: mover },
    ]);
    expect([alone.vx, apart.vx]).toEqual([0, 0]);
  });

  it('looks in every system a star is a member of', () => {
    const star = still({ x: 20 });
    const mover = makeStar({ x: 20, vx: 4 });
    const members = [{ system: 'one', idx: 0 }, { system: 'two', idx: 0 }, { system: 'two', idx: 1 }];
    expect(lendSystemMotion(members, (i) => [star, mover][i])).toEqual([{ kind: 'lent', star, from: mover }]);
  });
});
