// Systemic velocity: the members of each renderable-orbit system share one velocity. See README.md#systemic-velocity.

import type { NamedStar } from '../../parse/stars-parse';

interface SystemicGroup {
  anchorIdx: number | null;
  pairs: { pIdx: number; sIdx: number; q: number }[];
}

/** Renderable-orbit pairs per WDS root, gathered during the walk and reconciled after it. */
export class SystemicGroups {
  private readonly byRoot = new Map<string, SystemicGroup>();

  add(root: string, anchorIdx: number | null, pIdx: number, sIdx: number, q: number): void {
    let g = this.byRoot.get(root);
    if (g === undefined) {
      g = { anchorIdx, pairs: [] };
      this.byRoot.set(root, g);
    }
    if (g.anchorIdx === null) g.anchorIdx = anchorIdx;
    g.pairs.push({ pIdx, sIdx, q });
  }

  /** Writes each group's systemic velocity onto its members, read off the ones a motion was measured for. */
  reconcile(starAt: (idx: number) => NamedStar): void {
    for (const g of this.byRoot.values()) {
      const members = g.pairs.flatMap(({ pIdx, sIdx }) => [starAt(pIdx), starAt(sIdx)]);
      const shared = systemicVelocity(g, members, starAt);
      if (shared !== null) for (const star of members) Object.assign(star, shared, { motionMeasured: true });
    }
  }
}

type Velocity = Pick<NamedStar, 'vx' | 'vy' | 'vz'>;

const velocityOf = ({ vx, vy, vz }: NamedStar): Velocity => ({ vx, vy, vz });

/** Null where no member moves. */
function systemicVelocity(g: SystemicGroup, members: readonly NamedStar[], starAt: (idx: number) => NamedStar): Velocity | null {
  const moving = members.filter((s) => s.motionMeasured);
  if (moving.length === 0) return null;
  if (g.pairs.length > 1) {
    const anchor = starAt(g.anchorIdx ?? g.pairs[0].pIdx);
    return velocityOf(anchor.motionMeasured ? anchor : moving[0]);
  }
  if (moving.length === 1) return velocityOf(moving[0]);
  const [p, s] = members;
  const w = Math.max(0, Math.min(1, g.pairs[0].q));
  const blend = (a: number, b: number): number => (1 - w) * a + w * b;
  return { vx: blend(p.vx, s.vx), vy: blend(p.vy, s.vy), vz: blend(p.vz, s.vz) };
}
