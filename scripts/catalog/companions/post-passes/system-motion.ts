// A system member with no motion of its own takes its nearest moving member's velocity. See README.md#system-motion.

import { pushTo } from '../../../util/map-buckets-pure';
import { OPTICAL_DOUBLE_MIN_SEP_PC } from '../../multiplicity/binary-flags-pure';
import type { NamedStar } from '../../parse/stars-parse';

/** `system`: the WDS root and the one distance its rows state. */
export interface SystemMember {
  readonly system: string;
  readonly idx: number;
}

export type StillMemberOutcome =
  | { readonly kind: 'lent'; readonly star: NamedStar; readonly from: NamedStar }
  | { readonly kind: 'beyond-tidal-limit'; readonly star: NamedStar; readonly nearest: NamedStar }
  | { readonly kind: 'none-moves'; readonly star: NamedStar };

const apartPc = (a: NamedStar, b: NamedStar): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function nearestTo(star: NamedStar, movers: readonly NamedStar[]): NamedStar {
  return movers.reduce((best, m) => {
    const closer = apartPc(star, m) - apartPc(star, best);
    return closer < 0 || (closer === 0 && m.originKey < best.originKey) ? m : best;
  });
}

/** One outcome per member no motion was measured for; a lent motion is lent no further. */
export function lendSystemMotion(members: Iterable<SystemMember>, starAt: (idx: number) => NamedStar): StillMemberOutcome[] {
  const moversOf = new Map<string, NamedStar[]>();
  const systemsOf = new Map<NamedStar, string[]>();
  for (const { system, idx } of members) {
    const star = starAt(idx);
    if (star.motionMeasured) pushTo(moversOf, system, star);
    else pushTo(systemsOf, star, system);
  }
  return [...systemsOf].map(([star, systems]): StillMemberOutcome => {
    const movers = systems.flatMap((s) => moversOf.get(s) ?? []);
    if (movers.length === 0) return { kind: 'none-moves', star };
    const from = nearestTo(star, movers);
    if (apartPc(star, from) > OPTICAL_DOUBLE_MIN_SEP_PC) return { kind: 'beyond-tidal-limit', star, nearest: from };
    Object.assign(star, { vx: from.vx, vy: from.vy, vz: from.vz, motionMeasured: true });
    return { kind: 'lent', star, from };
  });
}
