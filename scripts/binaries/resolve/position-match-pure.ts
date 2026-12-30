// The manifest stars by sky cell, and the primaries' position match over them. See README.md#the-position-match.

import { unitVectorFromRaDec, type SkyPosition } from '../../../src/astro-core/equatorial-basis';
import { DEG_TO_RAD } from '../../../src/astro-core/astronomy-constants';
import { pyMod } from '../../../src/astro-core/angles';
import type { ManifestStar } from '../load/manifest-stars-pure';
import { COS_DEC_FLOOR, chordSqForTolerance, unitChordSq } from '../sky-geometry-pure';
import { POSITION_TOLERANCE_ARCSEC } from './identifier-position-pure';
import { pushTo } from '../../util/map-buckets-pure';

/** Star indices in 1°×1° cells, Dec shifted to non-negative. */
export type StarGrid = ReadonlyMap<number, readonly number[]>;

const cellKey = (raCell: number, decCell: number): number => raCell * 1000 + decCell;

/** Cells searched past the query's neighbours each way: a high-PM star gridded at its catalogue position (README.md#the-position-match). */
const GRID_PAD_CELLS = 1;

export function buildStarGrid(stars: readonly SkyPosition[]): StarGrid {
  const grid = new Map<number, number[]>();
  stars.forEach((s, i) => pushTo(grid, cellKey(Math.trunc(s.raDeg) % 360, Math.trunc(s.decDeg) + 90), i));
  return grid;
}

/** Every star in the cells a match at `pos` could come from. */
export function starsAround(pos: SkyPosition, grid: StarGrid): number[] {
  const cosDec = Math.max(Math.cos(pos.decDeg * DEG_TO_RAD), COS_DEC_FLOOR);
  const raWindow = Math.min(180, Math.max(1, Math.ceil(1 / cosDec)) + GRID_PAD_CELLS);
  const decWindow = 1 + GRID_PAD_CELLS;
  const baseRa = Math.trunc(pos.raDeg) % 360;
  const baseDec = Math.trunc(pos.decDeg) + 90;
  const cells = new Set<number>();
  for (let dDec = -decWindow; dDec <= decWindow; dDec++) {
    for (let dRa = -raWindow; dRa <= raWindow; dRa++) cells.add(cellKey(pyMod(baseRa + dRa, 360), baseDec + dDec));
  }
  return [...cells].flatMap((cell) => grid.get(cell) ?? []);
}

/** The star nearest `pos` at the WDS epoch, within `POSITION_TOLERANCE_ARCSEC`. */
export function nearestStar(pos: SkyPosition, grid: StarGrid, stars: readonly Pick<ManifestStar, 'direction'>[]): number | null {
  const q = unitVectorFromRaDec(pos.raDeg, pos.decDeg);
  let best: number | null = null;
  let bestSq = chordSqForTolerance(POSITION_TOLERANCE_ARCSEC);
  for (const i of starsAround(pos, grid)) {
    const d = unitChordSq(stars[i].direction, q);
    if (d < bestSq || (best === null && d === bestSq)) [best, bestSq] = [i, d];
  }
  return best;
}
