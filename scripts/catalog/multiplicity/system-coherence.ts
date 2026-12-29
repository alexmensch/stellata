/** Draws every record a kept pair row names at the distance that row states. See
 *  README.md#system-distance-coherence. */

import { HeldRecords } from '../companions/identity/held-records-pure';
import type { MultiplesTsvRow } from '../companions/multiples-row';
import { KM_S_TO_PC_YR, speedBand } from '../distance/velocity';
import { MAX_DIST_PC, type WalkedStar } from '../parse/stars-parse';
import { heldPhotometry, type HeldPhotometry, type SightlinePoint } from './held-photometry-pure';
import { pushTo } from '../../util/map-buckets-pure';
import { MULTIPLES_ROW_KEY } from '../../binaries/multiples-row-key-pure';
import { rowKeyText } from '../../util/sources/row-ref-pure';
import { dot } from '../../../src/astro-core/equatorial-basis';
import type { Records } from '../record/record-phase';

/** A pair row stating a different distance, outranked by a closer pair of the same star. */
export interface OutrankedRow {
  readonly row: string;
  readonly pc: number;
}

/** `row` is the multiples.tsv row the record's distance is read from. */
export type CoherenceVerdict = {
  readonly idx: number;
  readonly row: string;
  readonly outranked: readonly OutrankedRow[];
} & (
  | { readonly kind: 'moved'; readonly from: SightlinePoint; readonly to: SightlinePoint; readonly moved: Moved; readonly photometry: HeldPhotometry }
  | { readonly kind: 'at-system-distance' }
  | { readonly kind: 'unplaced' }
);

type Position = Pick<WalkedStar, 'x' | 'y' | 'z'>;

function starDist(p: Position): number {
  return Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z);
}

type Moved = Position & Pick<WalkedStar, 'motion'>;

/** Same direction, radial velocity and proper motion: the velocity across the line of sight scales with the distance. */
function alongSightline({ motion, ...star }: Moved, fromPc: number, toPc: number): Moved {
  const scale = toPc / fromPc;
  const u = { x: star.x / fromPc, y: star.y / fromPc, z: star.z / fromPc };
  const radial = dot(motion.velocity, u) * (1 - scale);
  return {
    x: star.x * scale, y: star.y * scale, z: star.z * scale,
    motion: {
      ...motion,
      velocity: {
        x: motion.velocity.x * scale + u.x * radial, y: motion.velocity.y * scale + u.y * radial, z: motion.velocity.z * scale + u.z * radial,
      },
    },
  };
}

/** The walk's own limits, on what a move ships. */
function refuseOutOfBounds(star: WalkedStar, row: string, toPc: number, { motion: { velocity } }: Moved): void {
  const what = `system coherence: ${star.originKey} moves to ${toPc.toFixed(0)} pc on ${row}`;
  if (toPc > MAX_DIST_PC) throw new Error(`${what}, past MAX_DIST_PC (${MAX_DIST_PC})`);
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  if (speedBand(speed) === 'clamped') throw new Error(`${what}, where its proper motion is ${(speed / KM_S_TO_PC_YR).toFixed(0)} km/s, past the sanity ceiling`);
}

const separationOf = (row: MultiplesTsvRow): number => row.sepArcsec ?? Infinity;

/** The placed row of the star's closest pair, the first of equals, else its first row. */
function closestPlaced(rows: readonly MultiplesTsvRow[]): MultiplesTsvRow {
  return rows.filter((r) => r.distPc !== null).reduce<MultiplesTsvRow | null>(
    (best, r) => (best === null || separationOf(r) < separationOf(best) ? r : best), null,
  ) ?? rows[0];
}

/** One verdict per record a pair row names, moving nothing: applySystemCoherence acts on them. */
export function systemCoherenceVerdicts(
  multiplesRows: readonly MultiplesTsvRow[],
  stars: Records<'walked'>,
  avAt: (position: Position) => number,
): CoherenceVerdict[] {
  const held = new HeldRecords(stars);
  const rowsOf = new Map<number, MultiplesTsvRow[]>();
  for (const row of multiplesRows) {
    if (row.orbitRole === 'standalone') continue;
    const idx = held.named(row);
    if (idx !== null) pushTo(rowsOf, idx, row);
  }
  return [...rowsOf].map(([idx, rows]): CoherenceVerdict => {
    const closest = closestPlaced(rows);
    const keyOf = (r: MultiplesTsvRow): string => rowKeyText(MULTIPLES_ROW_KEY, r);
    const outranked = rows.flatMap((r) => (r.distPc === null || r.distPc === closest.distPc ? [] : [{ row: keyOf(r), pc: r.distPc }]));
    const read = { idx, row: keyOf(closest), outranked };
    const toPc = closest.distPc;
    if (toPc === null) return { ...read, kind: 'unplaced' };
    const fromPc = starDist(stars[idx]);
    if (!(fromPc > 0) || !Number.isFinite(fromPc)) throw new Error(`system coherence: ${stars[idx].originKey} has no distance to move from`);
    if (Math.abs(toPc / fromPc - 1) < 1e-9) return { ...read, kind: 'at-system-distance' };
    const star = stars[idx];
    const moved = alongSightline(star, fromPc, toPc);
    refuseOutOfBounds(star, read.row, toPc, moved);
    const from = { pc: fromPc, av: avAt(star) };
    const to = { pc: toPc, av: avAt(moved) };
    return { ...read, kind: 'moved', from, to, moved, photometry: heldPhotometry(star, from, to) };
  });
}

/** Moves every `moved` record of `verdicts` onto its system's distance. */
export function applySystemCoherence(stars: Records<'walked'>, verdicts: readonly CoherenceVerdict[]): void {
  for (const v of verdicts) {
    if (v.kind !== 'moved') continue;
    const star = stars[v.idx];
    const { absmag, ci, radiusFactor } = v.photometry;
    Object.assign(star, v.moved, { absmag, ci, physicalRadius: star.physicalRadius * radiusFactor });
  }
}
