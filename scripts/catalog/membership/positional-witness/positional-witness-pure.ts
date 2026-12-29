// The positional witness. See README.md.

import {
  angularSeparationArcsec, raDecFromUnitVector, unitVectorFromRaDec, type SkyPosition,
} from '../../../../src/astro-core/equatorial-basis';
import { v70aPositionAt } from '../../gliese-astrometry-pure';
import { ascending } from '../../../../src/astro-core/order-pure';
import type { V70aAstrometry } from '../../gliese-parse-pure';
import type { Hip2AstrometryRow } from '../../sources/hip2-source';
import type { ObservedPosition, Tycho2Row } from '../../tycho2-parse';
import {
  carriedTo, isMoving, positionAt, separationArcsec, type MeasuredPosition, type MovingPosition,
} from '../../measured-position/measured-position-pure';
import { HIP2_REF_EPOCH, hip2Position, tycho2Motion, tycho2Position, type Hip2Place } from '../../measured-position/source-positions-pure';
import { pushTo } from '../../../util/map-buckets-pure';

/** In the 13.5″ → 20.7″ gap of the measured separations (README.md#the-tolerances). */
export const V70A_WITNESS_TOLERANCE_ARCSEC = 15;

/** See README.md#the-tolerances. */
export const HIPPARCOS_WITNESS_TOLERANCE_ARCSEC = 0.4;

export interface WitnessSeparation {
  tyc: string;
  separationArcsec: number;
}

/** `separations` lists every candidate, nearest first. */
export type WitnessVerdict =
  | { kind: 'match'; tyc: string; separations: readonly WitnessSeparation[] }
  | { kind: 'none'; separations: readonly WitnessSeparation[] }
  | { kind: 'several'; tycs: readonly string[]; separations: readonly WitnessSeparation[] };

function verdictOf(
  witness: (entry: Tycho2Row) => number,
  candidates: readonly Tycho2Row[],
  toleranceArcsec: number,
): WitnessVerdict {
  const separations = candidates
    .map((entry) => ({ tyc: entry.ref.row, separationArcsec: witness(entry) }))
    .sort((a, b) => ascending(a.separationArcsec, b.separationArcsec) || ascending(a.tyc, b.tyc));
  const inside = separations.filter((s) => s.separationArcsec <= toleranceArcsec).map((s) => s.tyc);
  if (inside.length === 0) return { kind: 'none', separations };
  if (inside.length === 1) return { kind: 'match', tyc: inside[0], separations };
  return { kind: 'several', tycs: inside, separations };
}

const skySeparationArcsec = (a: SkyPosition, b: SkyPosition): number =>
  angularSeparationArcsec(unitVectorFromRaDec(a.raDeg, a.decDeg), unitVectorFromRaDec(b.raDeg, b.decDeg));

type CarriedAt = (epoch: number) => SkyPosition;

/** Each coordinate of the source carried to the epoch its observed counterpart was measured at. */
function separationFromObserved(at: CarriedAt, observed: ObservedPosition): number {
  return skySeparationArcsec({ raDeg: at(observed.raEpoch).raDeg, decDeg: at(observed.decEpoch).decDeg }, observed);
}

/** README.md#the-two-witnesses. */
function separationFromSingleStar(at: CarriedAt, entry: Tycho2Row): number {
  const { solution, position } = tycho2Position(entry);
  return solution === 'mean' ? skySeparationArcsec(at(position.epoch.ra), position) : separationFromObserved(at, entry.observed);
}

export function witnessV70a(
  astrometry: V70aAstrometry, candidates: readonly Tycho2Row[],
): WitnessVerdict {
  const at: CarriedAt = (epoch) => v70aPositionAt(astrometry, epoch);
  return verdictOf((entry) => separationFromSingleStar(at, entry), candidates, V70A_WITNESS_TOLERANCE_ARCSEC);
}

/** Null where HIP2 publishes no proper motion. */
export function hipparcosAstrometry(row: Hip2Place): MovingPosition | null {
  const position = hip2Position(row);
  return isMoving(position) ? position : null;
}

export function witnessHipparcos(hip: MovingPosition, candidates: readonly Tycho2Row[]): WitnessVerdict {
  const at: CarriedAt = (epoch) => raDecFromUnitVector(carriedTo(hip, epoch));
  return verdictOf((entry) => separationFromObserved(at, entry.observed), candidates, HIPPARCOS_WITNESS_TOLERANCE_ARCSEC);
}

/** See README.md#a-hip-against-the-floors-sources. */
export const HIPPARCOS_FORWARD_TOLERANCE_ARCSEC = 1;

export interface NearHip {
  hip: number;
  separationArcsec: number;
}

/** A Gaia source within the tolerance of a HIP's carried position, with its G. */
export interface NearSource {
  sourceId: string;
  gMag: number;
  separationArcsec: number;
}

/** The HIPs whose HIP2 position lies within HIPPARCOS_FORWARD_TOLERANCE_ARCSEC
 *  of a source's, nearest first, each pair met at its `comparisonEpoch`. */
export type HipsNear = (source: MeasuredPosition) => NearHip[];

/** Cells four tolerances wide keep a packed three-axis key under 2^53. */
const CELL_RAD = 4 * (HIPPARCOS_FORWARD_TOLERANCE_ARCSEC / 3600) * (Math.PI / 180);
const CELL_OFFSET = 2 ** 16;
const AXIS = 2 ** 17;

const cellOf = (c: number): number => Math.floor(c / CELL_RAD) + CELL_OFFSET;
const cellKey = (cx: number, cy: number, cz: number): number => (cx * AXIS + cy) * AXIS + cz;

interface Nearby<K> {
  key: K;
  separationArcsec: number;
}

/** `HipsNear` over any keyed positions: a grid over unit vectors, so a query reads its own cell and the 26 around it. */
function positionsNear<K>(positions: Iterable<readonly [K, MovingPosition]>): (source: MeasuredPosition) => Nearby<K>[] {
  interface Entry { key: K; order: number; position: MovingPosition }
  const byEpoch = new Map<number, Map<number, Entry[]>>();
  const gridAt = (epoch: number): Map<number, Entry[]> => {
    const held = byEpoch.get(epoch);
    if (held !== undefined) return held;
    const grid = new Map<number, Entry[]>();
    let order = 0;
    for (const [key, position] of positions) {
      const u = carriedTo(position, epoch);
      pushTo(grid, cellKey(cellOf(u.x), cellOf(u.y), cellOf(u.z)), { key, order: order++, position });
    }
    byEpoch.set(epoch, grid);
    return grid;
  };
  return (source) => {
    const gridEpoch = isMoving(source) ? HIP2_REF_EPOCH : source.epoch.ra;
    const at = positionAt(source, gridEpoch);
    if (at.kind === 'no-motion') throw new Error('a source with no motion measured at two epochs');
    const grid = gridAt(gridEpoch);
    const cx = cellOf(at.direction.x);
    const cy = cellOf(at.direction.y);
    const cz = cellOf(at.direction.z);
    const out: (Nearby<K> & { order: number })[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const cell = grid.get(cellKey(cx + dx, cy + dy, cz + dz));
          if (cell === undefined) continue;
          for (const { key, order, position } of cell) {
            const apart = separationArcsec(source, position);
            if (apart <= HIPPARCOS_FORWARD_TOLERANCE_ARCSEC) out.push({ key, order, separationArcsec: apart });
          }
        }
      }
    }
    return out.length < 2 ? out : out.sort((a, b) => ascending(a.separationArcsec, b.separationArcsec) || a.order - b.order);
  };
}

export function hipsNear(hips: ReadonlyMap<number, MovingPosition>): HipsNear {
  const near = positionsNear(hips);
  return (source) => near(source).map(({ key, separationArcsec: apart }) => ({ hip: key, separationArcsec: apart }));
}

/** Every HIP2 row with a proper motion to carry it by, indexed. */
export function hip2Near(hip2: ReadonlyMap<number, Hip2AstrometryRow>): HipsNear {
  const carried = new Map<number, MovingPosition>();
  for (const [hip, row] of hip2) {
    const astrometry = hipparcosAstrometry(row);
    if (astrometry !== null) carried.set(hip, astrometry);
  }
  return hipsNear(carried);
}

/** The nearest candidate decides only at this fraction of the runner-up's distance or less. */
export const POSITION_RUNNERUP_FACTOR = 0.5;

/** The one Gaia source a HIP's position names: README.md#the-star-a-hip-names. */
export interface PlacedSource {
  sourceId: string;
  separationArcsec: number;
}

/** `near` must hold every source within HIPPARCOS_FORWARD_TOLERANCE_ARCSEC: README.md#the-star-a-hip-names. */
export function placedSource(near: readonly PlacedSource[]): PlacedSource | null {
  const [first, runnerUp] = [...near].sort((a, b) => ascending(a.separationArcsec, b.separationArcsec));
  if (first === undefined || !hipparcosNamesSource(first.separationArcsec)) return null;
  return runnerUp === undefined || first.separationArcsec <= POSITION_RUNNERUP_FACTOR * runnerUp.separationArcsec ? first : null;
}

/** HIP2's position carried on one motion Tycho-2 states for an entry it names the HIP on. */
interface OtherReading {
  readonly hip: number;
  readonly carried: MovingPosition;
}

/** Every place a HIP's position is read at: README.md#a-source-with-no-motion. */
export interface HipReadings {
  /** On HIP2's own motion. */
  readonly own: HipsNear;
  readonly others: readonly OtherReading[];
  /** The other readings a source with no motion of its own is near. */
  readonly othersNear: (source: MeasuredPosition) => { reading: OtherReading; separationArcsec: number }[];
}

export function hipReadings(
  hip2: ReadonlyMap<number, Hip2AstrometryRow>, tycho2: ReadonlyMap<string, Tycho2Row>,
): HipReadings {
  const others: OtherReading[] = [];
  for (const entry of tycho2.values()) {
    const { hip } = entry;
    const row = hip === null ? undefined : hip2.get(hip);
    const motion = tycho2Motion(entry);
    if (hip === null || row === undefined || motion === null) continue;
    others.push({ hip, carried: { ...hip2Position(row), motion } });
  }
  const near = positionsNear(others.map((o) => [o, o.carried] as const));
  return {
    own: hip2Near(hip2),
    others,
    othersNear: (source) => near(source).map(({ key, separationArcsec: apart }) => ({ reading: key, separationArcsec: apart })),
  };
}

/** Whether any reading of any HIP weighs the source, so whether the astrometry pull has to hold it. */
export function nearAnyReading(readings: HipReadings, source: MeasuredPosition): boolean {
  return readings.own(source).length > 0 || (!isMoving(source) && readings.othersNear(source).length > 0);
}

/** Every HIP's placed source; one with no motion of its own only where every other reading names it too. */
export function placedSources(sources: Iterable<readonly [string, MeasuredPosition]>, readings: HipReadings): Map<number, PlacedSource> {
  const moving = new Map<number, PlacedSource[]>();
  const motionless = new Map<number, PlacedSource[]>();
  const byReading = new Map<OtherReading, PlacedSource[]>();
  for (const [sourceId, source] of sources) {
    for (const { hip, separationArcsec: apart } of readings.own(source)) {
      pushTo(isMoving(source) ? moving : motionless, hip, { sourceId, separationArcsec: apart });
    }
    if (isMoving(source)) continue;
    for (const { reading, separationArcsec: apart } of readings.othersNear(source)) pushTo(byReading, reading, { sourceId, separationArcsec: apart });
  }
  const placed = new Map<number, PlacedSource>();
  const unmoved = new Map<number, string>();
  for (const hip of new Set([...moving.keys(), ...motionless.keys()])) {
    const source = placedSource([...moving.get(hip) ?? [], ...motionless.get(hip) ?? []]);
    if (source === null) continue;
    placed.set(hip, source);
    if (motionless.get(hip)?.some((s) => s.sourceId === source.sourceId)) unmoved.set(hip, source.sourceId);
  }
  for (const reading of readings.others) {
    const named = unmoved.get(reading.hip);
    if (named === undefined) continue;
    if (placedSource([...moving.get(reading.hip) ?? [], ...byReading.get(reading) ?? []])?.sourceId !== named) placed.delete(reading.hip);
  }
  return placed;
}

export const hipparcosNamesSource = (separationArcsec: number): boolean =>
  separationArcsec <= HIPPARCOS_WITNESS_TOLERANCE_ARCSEC;
