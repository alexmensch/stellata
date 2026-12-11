/** Physical record overlaps: README.md#overlap-gate. */

import { R_SUN_PC } from '../../../src/astro-core/astronomy-constants';
import { RECORD_FIELD_KINDS, recordHasLight } from '../../../src/catalog-format/record/catalog-pure';
import type { Sorted } from '../record/record-phase';

export interface OverlapPoint {
  x: number;
  y: number;
  z: number;
}

export interface OverlapRecord extends OverlapPoint {
  /** Solar radii. */
  physicalRadius: number;
  flags: number;
}

export type OverlapPosition = (record: OverlapRecord) => OverlapPoint;

// `kind` ties the rounding to catalog.bin's wire type: changing it there fails the typecheck here.
const asShipped = (_kind: 'f32', value: number): number => Math.fround(value);

export const shippedPosition: OverlapPosition = (r) => ({
  x: asShipped(RECORD_FIELD_KINDS.x, r.x),
  y: asShipped(RECORD_FIELD_KINDS.y, r.y),
  z: asShipped(RECORD_FIELD_KINDS.z, r.z),
});

export type OverlapExemption = (a: number, b: number) => boolean;

/** The exemption rule: README.md#overlap-gate. */
export function orbitChainExemption(
  relations: ReadonlyArray<readonly [number, number]>,
): OverlapExemption {
  const children = new Map<number, number[]>();
  for (const [p, c] of relations) {
    const list = children.get(p);
    if (list) list.push(c); else children.set(p, [c]);
  }
  const descends = (from: number, to: number): boolean => {
    const seen = new Set<number>([from]);
    const stack = [from];
    while (stack.length > 0) {
      for (const c of children.get(stack.pop() as number) ?? []) {
        if (c === to) return true;
        if (!seen.has(c)) { seen.add(c); stack.push(c); }
      }
    }
    return false;
  };
  return (a, b) => descends(a, b) || descends(b, a);
}

/** Index pairs `[i, j]`, `i < j`, of records drawn inside one another at
 *  `position`. A no-light record is drawn nowhere. */
export function physicalOverlaps(
  records: Sorted<OverlapRecord>,
  position: OverlapPosition,
  exempt: OverlapExemption,
): Array<[number, number]> {
  const drawn = Array.from(records.keys()).filter((i) => recordHasLight(records[i].flags));
  let maxRadius = 0;
  for (const i of drawn) {
    if (records[i].physicalRadius > maxRadius) maxRadius = records[i].physicalRadius;
  }
  const maxReach = 2 * maxRadius * R_SUN_PC;
  const placed = records.map((r) => ({ ...position(r), physicalRadius: r.physicalRadius }));
  const order = drawn.sort((i, j) => placed[i].x - placed[j].x);
  const out: Array<[number, number]> = [];
  for (let s = 0; s < order.length; s++) {
    const a = placed[order[s]];
    for (let t = s + 1; t < order.length; t++) {
      const b = placed[order[t]];
      if (b.x - a.x >= maxReach) break;
      const reach = (a.physicalRadius + b.physicalRadius) * R_SUN_PC;
      if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) >= reach) continue;
      const i = Math.min(order[s], order[t]);
      const j = Math.max(order[s], order[t]);
      if (exempt(i, j)) continue;
      out.push([i, j]);
    }
  }
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

export interface OverlapLabelled {
  syntheticId: string | null;
  gaiaSourceId: string | null;
  hip: number | null;
}

export function overlapLabel(record: OverlapLabelled, index: number): string {
  if (record.syntheticId !== null) return record.syntheticId;
  if (record.gaiaSourceId !== null) return `gaia ${record.gaiaSourceId}`;
  if (record.hip !== null) return `hip ${record.hip}`;
  return `record ${index}`;
}
