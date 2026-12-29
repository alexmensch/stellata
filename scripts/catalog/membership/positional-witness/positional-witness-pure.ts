// The positional witness. See README.md.

import {
  angularSeparationArcsec, skyPositionAtEpoch, unitVectorFromRaDec,
  type SkyPosition, type UnitVector,
} from '../../../../src/astro-core/equatorial-basis';
import { v70aPositionAt } from '../../gliese-astrometry-pure';
import { ascending } from '../../../../src/astro-core/order-pure';
import type { V70aAstrometry } from '../../gliese-parse-pure';
import type { Hip2AstrometryRow } from '../../sources/hip2-source';
import { HIPPARCOS_EPOCH_JYEAR } from '../../../../src/astro-core/astronomy-constants';
import type { ObservedPosition, Tycho2Row } from '../../tycho2-parse';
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

function separationArcsec(a: SkyPosition, b: SkyPosition): number {
  return angularSeparationArcsec(
    unitVectorFromRaDec(a.raDeg, a.decDeg), unitVectorFromRaDec(b.raDeg, b.decDeg),
  );
}

type PositionAt = (epoch: number) => SkyPosition;

/** Each coordinate of the source carried to the epoch its observed counterpart was measured at. */
function separationFromObserved(at: PositionAt, observed: ObservedPosition): number {
  return separationArcsec({ raDeg: at(observed.raEpoch).raDeg, decDeg: at(observed.decEpoch).decDeg }, observed);
}

/** README.md#the-two-witnesses. */
function separationFromSingleStar(at: PositionAt, entry: Tycho2Row): number {
  if (entry.isPhotocentre || entry.fromIcrs) return separationFromObserved(at, entry.observed);
  return separationArcsec(at(entry.epoch), entry);
}

export function witnessV70a(
  astrometry: V70aAstrometry, candidates: readonly Tycho2Row[],
): WitnessVerdict {
  const at: PositionAt = (epoch) => v70aPositionAt(astrometry, epoch);
  return verdictOf((entry) => separationFromSingleStar(at, entry), candidates, V70A_WITNESS_TOLERANCE_ARCSEC);
}

/** HIP2's position and proper motion, both required: the carry has nothing to carry by without them. */
export interface HipparcosAstrometry {
  raDeg: number;
  decDeg: number;
  pmRaMasyr: number;
  pmDeMasyr: number;
}

/** Null where HIP2 publishes no proper motion. */
export function hipparcosAstrometry(row: Hip2AstrometryRow): HipparcosAstrometry | null {
  const { raDeg, decDeg, pmRaMasyr, pmDeMasyr } = row;
  return pmRaMasyr === null || pmDeMasyr === null ? null : { raDeg, decDeg, pmRaMasyr, pmDeMasyr };
}

export function hipparcosPositionAt(hip: HipparcosAstrometry, epoch: number): SkyPosition {
  return skyPositionAtEpoch(hip, { pmRaMasyr: hip.pmRaMasyr, pmDecMasyr: hip.pmDeMasyr }, HIPPARCOS_EPOCH_JYEAR, epoch);
}

export function witnessHipparcos(hip: HipparcosAstrometry, candidates: readonly Tycho2Row[]): WitnessVerdict {
  const at: PositionAt = (epoch) => hipparcosPositionAt(hip, epoch);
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

/** The HIPs whose HIP2 position, carried to `epoch`, lies within
 *  HIPPARCOS_FORWARD_TOLERANCE_ARCSEC of `at`, nearest first. */
export type HipsNear = (at: SkyPosition, epoch: number) => NearHip[];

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
function positionsNear<K>(positions: Iterable<readonly [K, HipparcosAstrometry]>): (at: SkyPosition, epoch: number) => Nearby<K>[] {
  interface Placed { key: K; order: number; u: UnitVector }
  const byEpoch = new Map<number, Map<number, Placed[]>>();
  const gridAt = (epoch: number): Map<number, Placed[]> => {
    const held = byEpoch.get(epoch);
    if (held !== undefined) return held;
    const grid = new Map<number, Placed[]>();
    let order = 0;
    for (const [key, astrometry] of positions) {
      const { raDeg, decDeg } = hipparcosPositionAt(astrometry, epoch);
      const u = unitVectorFromRaDec(raDeg, decDeg);
      pushTo(grid, cellKey(cellOf(u.x), cellOf(u.y), cellOf(u.z)), { key, order: order++, u });
    }
    byEpoch.set(epoch, grid);
    return grid;
  };
  return (at, epoch) => {
    const grid = gridAt(epoch);
    const u = unitVectorFromRaDec(at.raDeg, at.decDeg);
    const cx = cellOf(u.x);
    const cy = cellOf(u.y);
    const cz = cellOf(u.z);
    const out: (Nearby<K> & { order: number })[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const cell = grid.get(cellKey(cx + dx, cy + dy, cz + dz));
          if (cell === undefined) continue;
          for (const entry of cell) {
            const separationArcsec = angularSeparationArcsec(u, entry.u);
            if (separationArcsec <= HIPPARCOS_FORWARD_TOLERANCE_ARCSEC) out.push({ key: entry.key, order: entry.order, separationArcsec });
          }
        }
      }
    }
    return out.length < 2 ? out : out.sort((a, b) => ascending(a.separationArcsec, b.separationArcsec) || a.order - b.order);
  };
}

export function hipsNear(hips: ReadonlyMap<number, HipparcosAstrometry>): HipsNear {
  const near = positionsNear(hips);
  return (at, epoch) => near(at, epoch).map(({ key, separationArcsec }) => ({ hip: key, separationArcsec }));
}

/** Every HIP2 row with a proper motion to carry it by, indexed. */
export function hip2Near(hip2: ReadonlyMap<number, Hip2AstrometryRow>): HipsNear {
  const carried = new Map<number, HipparcosAstrometry>();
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

/** See README.md#the-star-a-hip-names. */
export function hipsNearSource(near: HipsNear, source: SkyPosition & { refEpoch: number }, motion: SourceMotion | null): NearHip[] {
  return motion === null
    ? near(source, source.refEpoch)
    : near(skyPositionAtEpoch(source, motion, source.refEpoch, HIPPARCOS_EPOCH_JYEAR), HIPPARCOS_EPOCH_JYEAR);
}

/** A Gaia source as the astrometry pull states it, with or without a proper motion. */
export interface CandidateSource extends SkyPosition {
  refEpoch: number;
  pmraMasyr: number | null;
  pmdecMasyr: number | null;
}

/** HIP2's position carried on one motion Tycho-2 measured for an entry it names the HIP on. */
interface OtherReading {
  readonly hip: number;
  readonly carried: HipparcosAstrometry;
}

/** Every place a HIP's position is read at: README.md#a-source-with-no-motion. */
export interface HipReadings {
  /** On HIP2's own motion. */
  readonly own: HipsNear;
  readonly others: readonly OtherReading[];
  /** The other readings a source with no motion of its own is near. */
  readonly othersNear: (source: SkyPosition & { refEpoch: number }) => { reading: OtherReading; separationArcsec: number }[];
}

export function hipReadings(
  hip2: ReadonlyMap<number, Hip2AstrometryRow>, tycho2: ReadonlyMap<string, Tycho2Row>,
): HipReadings {
  const others: OtherReading[] = [];
  for (const { hip, pmRaMasyr, pmDecMasyr } of tycho2.values()) {
    const row = hip === null ? undefined : hip2.get(hip);
    if (hip === null || row === undefined || pmRaMasyr === null || pmDecMasyr === null) continue;
    others.push({ hip, carried: { raDeg: row.raDeg, decDeg: row.decDeg, pmRaMasyr, pmDeMasyr: pmDecMasyr } });
  }
  const near = positionsNear(others.map((o) => [o, o.carried] as const));
  return {
    own: hip2Near(hip2),
    others,
    othersNear: (source) => near(source, source.refEpoch).map(({ key, separationArcsec }) => ({ reading: key, separationArcsec })),
  };
}

/** Whether any reading of any HIP weighs the source, so whether the astrometry pull has to hold it. */
export function nearAnyReading(readings: HipReadings, source: SkyPosition & { refEpoch: number }, motion: SourceMotion | null): boolean {
  return hipsNearSource(readings.own, source, motion).length > 0 || (motion === null && readings.othersNear(source).length > 0);
}

/** Every HIP's placed source; one with no motion of its own only where every other reading names it too. */
export function placedSources(sources: ReadonlyMap<string, CandidateSource>, readings: HipReadings): Map<number, PlacedSource> {
  const moving = new Map<number, PlacedSource[]>();
  const motionless = new Map<number, PlacedSource[]>();
  const byReading = new Map<OtherReading, PlacedSource[]>();
  for (const [sourceId, row] of sources) {
    const motion = motionOfSource(row);
    for (const { hip, separationArcsec } of hipsNearSource(readings.own, row, motion)) {
      pushTo(motion === null ? motionless : moving, hip, { sourceId, separationArcsec });
    }
    if (motion !== null) continue;
    for (const { reading, separationArcsec } of readings.othersNear(row)) pushTo(byReading, reading, { sourceId, separationArcsec });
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

export interface SourceMotion {
  pmRaMasyr: number;
  pmDecMasyr: number;
}

export const sourceMotion = (pmRaMasyr: number | null, pmDecMasyr: number | null): SourceMotion | null =>
  pmRaMasyr === null || pmDecMasyr === null ? null : { pmRaMasyr, pmDecMasyr };

export const motionOfSource = ({ pmraMasyr, pmdecMasyr }: Pick<CandidateSource, 'pmraMasyr' | 'pmdecMasyr'>): SourceMotion | null =>
  sourceMotion(pmraMasyr, pmdecMasyr);

/** A Gaia source's position at its reference epoch, with the proper motion that carries it. */
export interface SourceAstrometry extends SkyPosition, SourceMotion {
  refEpoch: number;
}

/** The source carried back to J1991.25, against HIP2's position there: README.md#a-source-against-its-hip. */
export function hipparcosSeparationFromSource(hip: SkyPosition, source: SourceAstrometry): number {
  return separationArcsec(skyPositionAtEpoch(source, source, source.refEpoch, HIPPARCOS_EPOCH_JYEAR), hip);
}

export const hipparcosNamesSource = (separationArcsec: number): boolean =>
  separationArcsec <= HIPPARCOS_WITNESS_TOLERANCE_ARCSEC;
