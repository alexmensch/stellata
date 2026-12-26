/** Draws every record a kept pair row names at the distance that row states. See
 *  README.md#system-distance-coherence. */

import type { MultiplesTsvRow } from '../companions/multiples-row';
import type { WalkedStar } from '../parse/stars-parse';
import { MULTIPLES_ROW_KEY } from '../../binaries/multiples-row-key-pure';
import { rowKeyText } from '../../util/sources/row-ref-pure';
import { dot } from '../../../src/astro-core/equatorial-basis';
import { absoluteMagnitude, apparentMagnitude } from '../../../src/astro-core/perceptual-magnitude';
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
  | { readonly kind: 'moved'; readonly fromPc: number; readonly toPc: number; readonly toAbsmag: number; readonly radiusFactor: number }
  | { readonly kind: 'at-system-distance' }
  | { readonly kind: 'unplaced' }
);

type Position = Pick<WalkedStar, 'x' | 'y' | 'z'>;

function starDist(p: Position): number {
  return Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z);
}

/** See README.md#system-distance-coherence Brightness invariance. */
export function snapPhotometry(
  absmag: number, from: SightlinePoint, to: SightlinePoint,
): { toAbsmag: number; radiusFactor: number } {
  const toAbsmag = absoluteMagnitude(apparentMagnitude(absmag, from.pc) + from.av - to.av, to.pc);
  return { toAbsmag, radiusFactor: Math.pow(10, (absmag - toAbsmag) / 5) };
}

/** A distance and the Sol-to-star A_V there. */
export interface SightlinePoint {
  readonly pc: number;
  readonly av: number;
}

/** Coherence holds the de-extincted apparent magnitude across a move: no A_V at either end. */
const DUST_FREE = 0;

/** Same direction, radial velocity and proper motion: the velocity across the line of sight scales with the distance. */
function repositionRadially(star: WalkedStar, m: CoherenceVerdict & { kind: 'moved' }): void {
  const scale = m.toPc / m.fromPc;
  const u = { x: star.x / m.fromPc, y: star.y / m.fromPc, z: star.z / m.fromPc };
  const radial = dot({ x: star.vx, y: star.vy, z: star.vz }, u) * (1 - scale);
  star.vx = star.vx * scale + u.x * radial;
  star.vy = star.vy * scale + u.y * radial;
  star.vz = star.vz * scale + u.z * radial;
  star.x *= scale;
  star.y *= scale;
  star.z *= scale;
  star.physicalRadius *= m.radiusFactor;
  star.absmag = m.toAbsmag;
}

/** A row's record: by its Gaia source, else by its HIP. */
function recordResolver(stars: Records<'walked'>): (row: MultiplesTsvRow) => number | undefined {
  const byGaia = new Map<string, number>();
  const byHip = new Map<number, number>();
  stars.forEach((s, i) => {
    if (s.gaiaSourceId !== null && !byGaia.has(s.gaiaSourceId)) byGaia.set(s.gaiaSourceId, i);
    if (s.hip !== null && !byHip.has(s.hip)) byHip.set(s.hip, i);
  });
  return ({ gaiaSourceId, hip }) => (gaiaSourceId === null ? undefined : byGaia.get(gaiaSourceId)) ?? (hip === null ? undefined : byHip.get(hip));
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
): CoherenceVerdict[] {
  const recordOf = recordResolver(stars);
  const rowsOf = new Map<number, MultiplesTsvRow[]>();
  for (const row of multiplesRows) {
    if (row.orbitRole === 'standalone') continue;
    const idx = recordOf(row);
    if (idx === undefined) continue;
    const held = rowsOf.get(idx);
    if (held === undefined) rowsOf.set(idx, [row]);
    else held.push(row);
  }
  return [...rowsOf].map(([idx, rows]): CoherenceVerdict => {
    const from = closestPlaced(rows);
    const keyOf = (r: MultiplesTsvRow): string => rowKeyText(MULTIPLES_ROW_KEY, r);
    const outranked = rows.flatMap((r) => (r.distPc === null || r.distPc === from.distPc ? [] : [{ row: keyOf(r), pc: r.distPc }]));
    const read = { idx, row: keyOf(from), outranked };
    const toPc = from.distPc;
    if (toPc === null) return { ...read, kind: 'unplaced' };
    const fromPc = starDist(stars[idx]);
    if (!(fromPc > 0) || !Number.isFinite(fromPc)) throw new Error(`system coherence: ${stars[idx].originKey} has no distance to move from`);
    if (Math.abs(toPc / fromPc - 1) < 1e-9) return { ...read, kind: 'at-system-distance' };
    return {
      ...read, kind: 'moved', fromPc, toPc,
      ...snapPhotometry(stars[idx].absmag, { pc: fromPc, av: DUST_FREE }, { pc: toPc, av: DUST_FREE }),
    };
  });
}

/** Moves every `moved` record of `verdicts` onto its system's distance. */
export function applySystemCoherence(stars: Records<'walked'>, verdicts: readonly CoherenceVerdict[]): void {
  for (const v of verdicts) if (v.kind === 'moved') repositionRadially(stars[v.idx], v);
}
